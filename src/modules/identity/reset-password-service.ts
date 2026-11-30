import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";
import { getMailConfig } from "@/lib/mail/config";
import { enqueuePasswordResetMail } from "@/lib/queue/producer";
import {
  consumeRateLimit,
  hashRateLimitSubject,
  loginIdentifierRateLimitKey,
} from "@/lib/security/rate-limit";
import { AUTH_POLICY, normalizeIdentifier } from "@/modules/identity/auth-policy";
import { hashPassword, validatePassword, verifyPassword } from "@/modules/identity/password";
import { writeAudit } from "@/modules/identity/audit-service";
import type { AuthRequestMeta } from "@/modules/identity/auth-service";
import type { ActorContext } from "@/modules/identity/user-service";

const RESET_RATE_LIMIT = { limit: 5, windowSeconds: 15 * 60 };

export function hashResetToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function buildResetUrl(rawToken: string): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

function assertPassword(
  password: string,
  context: { username?: string | null; email?: string | null; displayName?: string | null },
): void {
  const result = validatePassword(password, context);
  if (!result.valid) {
    throw new AppError(result.errors[0] ?? "รหัสผ่านไม่เป็นไปตามข้อกำหนด", {
      code: "WEAK_PASSWORD",
      httpStatus: 400,
    });
  }
}

export interface PasswordResetRequestResult {
  /** Always true; the response must not reveal whether the account exists. */
  requested: true;
  /** Only populated in non-production to keep local testing possible. */
  developmentResetUrl?: string;
}

/**
 * Starts the password reset workflow.
 *
 * With SMTP configured the link is mailed by the worker. Without it, the link is
 * written to the server log in development only, and administrators can generate
 * a one-time link from the user detail page.
 */
export async function requestPasswordReset(
  identifier: string,
  meta: AuthRequestMeta,
): Promise<PasswordResetRequestResult> {
  const normalized = normalizeIdentifier(identifier);

  const resetLimit = await consumeRateLimit(
    loginIdentifierRateLimitKey(`password-reset:${normalized}`),
    RESET_RATE_LIMIT.limit,
    RESET_RATE_LIMIT.windowSeconds,
  );

  if (!resetLimit.allowed) {
    // Return the same shape as success so the response cannot be used to probe
    // which accounts exist, but do not create another token.
    logger.warn(
      { identifierHash: hashRateLimitSubject(normalized) },
      "Password reset rate limit exceeded",
    );
    return { requested: true };
  }

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ username: normalized }, { email: normalized }],
      status: "ACTIVE",
    },
    include: { profile: { select: { displayName: true } } },
  });

  if (!user) {
    // Same shape and timing class as the success response.
    return { requested: true };
  }

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + AUTH_POLICY.passwordResetTokenMinutes * 60_000);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        requestedIp: meta.ipAddress,
      },
    });

    await writeAudit(
      {
        actorUserId: user.id,
        action: "auth.password_reset.requested",
        entityType: "user",
        entityId: user.id,
        ...meta,
      },
      tx,
    );
  });

  const resetUrl = buildResetUrl(rawToken);
  const isProduction = process.env.NODE_ENV === "production";

  if (getMailConfig() && user.email) {
    try {
      await enqueuePasswordResetMail({
        to: user.email,
        url: resetUrl,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      // The answer must not change; the user can ask again and admins can help.
      logger.error({ err: error, userId: user.id }, "Unable to queue the password reset email");
    }
  } else if (!isProduction) {
    logger.info({ userId: user.id, resetUrl }, "Password reset link generated (development only)");
  }

  return {
    requested: true,
    ...(isProduction ? {} : { developmentResetUrl: resetUrl }),
  };
}

/**
 * Admin-initiated one-time reset link. The raw token is returned exactly once
 * to the administrator and is never persisted in clear text.
 */
export async function createPasswordResetLink(
  userId: string,
  actor: ActorContext,
): Promise<{ url: string; expiresAt: Date }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, status: true },
  });

  if (!user) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  if (user.status !== "ACTIVE") {
    throw new AppError("ไม่สามารถสร้างลิงก์สำหรับบัญชีที่ปิดการใช้งานได้", {
      code: "USER_INACTIVE",
      httpStatus: 400,
    });
  }

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + AUTH_POLICY.passwordResetTokenMinutes * 60_000);

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    await tx.passwordResetToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
        requestedIp: actor.ipAddress,
      },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "auth.password_reset.link_created_by_admin",
        entityType: "user",
        entityId: userId,
        changes: { expiresAt: expiresAt.toISOString() },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });

  return { url: buildResetUrl(rawToken), expiresAt };
}

export async function resetPassword(
  rawToken: string,
  newPassword: string,
  meta: AuthRequestMeta,
): Promise<void> {
  const tokenHash = hashResetToken(rawToken);

  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: {
      user: { include: { profile: { select: { displayName: true } } } },
    },
  });

  if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
    throw new AppError("ลิงก์ตั้งรหัสผ่านไม่ถูกต้องหรือหมดอายุแล้ว", {
      code: "INVALID_RESET_TOKEN",
      httpStatus: 400,
    });
  }

  if (record.user.status !== "ACTIVE") {
    throw new AppError("บัญชีผู้ใช้ถูกปิดการใช้งาน", { code: "USER_INACTIVE", httpStatus: 403 });
  }

  assertPassword(newPassword, {
    username: record.user.username,
    email: record.user.email,
    displayName: record.user.profile?.displayName,
  });

  const passwordHash = await hashPassword(newPassword);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: record.userId },
      data: {
        passwordHash,
        passwordChangedAt: now,
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        sessionVersion: { increment: 1 },
      },
    });

    await tx.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: now },
    });

    await tx.passwordResetToken.updateMany({
      where: { userId: record.userId, usedAt: null, id: { not: record.id } },
      data: { usedAt: now },
    });

    await writeAudit(
      {
        actorUserId: record.userId,
        action: "auth.password_reset.completed",
        entityType: "user",
        entityId: record.userId,
        ...meta,
      },
      tx,
    );
  });
}

export async function changeOwnPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  meta: AuthRequestMeta,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: { select: { displayName: true } } },
  });

  if (!user) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  if (!user.passwordHash) {
    throw new AppError("บัญชีนี้ยังไม่มีรหัสผ่านภายในระบบ กรุณาใช้การตั้งรหัสผ่านใหม่", {
      code: "PASSWORD_NOT_SET",
      httpStatus: 400,
    });
  }

  const currentValid = await verifyPassword(user.passwordHash, currentPassword);

  if (!currentValid) {
    throw new AppError("รหัสผ่านปัจจุบันไม่ถูกต้อง", {
      code: "INVALID_CURRENT_PASSWORD",
      httpStatus: 400,
    });
  }

  if (currentPassword === newPassword) {
    throw new AppError("รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน", {
      code: "PASSWORD_REUSED",
      httpStatus: 400,
    });
  }

  assertPassword(newPassword, {
    username: user.username,
    email: user.email,
    displayName: user.profile?.displayName,
  });

  const passwordHash = await hashPassword(newPassword);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        sessionVersion: { increment: 1 },
      },
    });

    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    await writeAudit(
      {
        actorUserId: userId,
        action: "auth.password.changed",
        entityType: "user",
        entityId: userId,
        ...meta,
      },
      tx,
    );
  });
}
