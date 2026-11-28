import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError, isAppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";
import {
  consumeRateLimit,
  loginIdentifierRateLimitKey,
  loginIpRateLimitKey,
} from "@/lib/security/rate-limit";
import {
  AUTH_POLICY,
  applyFailedLoginAttempt,
  isLockActive,
  normalizeIdentifier,
  normalizeUsername,
} from "@/modules/identity/auth-policy";
import { buildUserAccess, type UserAccess } from "@/modules/identity/access";
import {
  safelyWriteLoginHistory,
  writeAudit,
  writeLoginHistory,
} from "@/modules/identity/audit-service";
import { decideGoogleAccess, type GoogleIdentity } from "@/modules/identity/google-policy";
import { verifyPasswordOrDummy } from "@/modules/identity/password";
import { DEFAULT_OAUTH_ROLE } from "@/modules/identity/roles";
import { userAccessInclude } from "@/modules/identity/user-access-service";

export interface AuthRequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface CredentialsLoginInput extends AuthRequestMeta {
  identifier: string;
  password: string;
}

const INVALID_CREDENTIALS_MESSAGE = "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง";

/**
 * Credentials authentication with Redis rate limiting, database-backed account
 * lockout, constant-work password verification, login history and audit logs.
 *
 * Every failure is intentionally opaque to the caller so that usernames cannot
 * be enumerated through the login form.
 */
export async function authenticateCredentials(input: CredentialsLoginInput): Promise<UserAccess> {
  const identifier = normalizeIdentifier(input.identifier);
  const meta: AuthRequestMeta = {
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  };

  const [ipLimit, identifierLimit] = await Promise.all([
    consumeRateLimit(
      loginIpRateLimitKey(input.ipAddress ?? "unknown"),
      AUTH_POLICY.loginRateLimit.perIp.limit,
      AUTH_POLICY.loginRateLimit.perIp.windowSeconds,
    ),
    consumeRateLimit(
      loginIdentifierRateLimitKey(identifier),
      AUTH_POLICY.loginRateLimit.perIdentifier.limit,
      AUTH_POLICY.loginRateLimit.perIdentifier.windowSeconds,
    ),
  ]);

  if (!ipLimit.allowed || !identifierLimit.allowed) {
    logger.warn(
      { identifierHash: hashIdentifier(identifier), ipAddress: input.ipAddress },
      "Login rate limit exceeded",
    );
    throw new AppError("พยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่", {
      code: "RATE_LIMITED",
      httpStatus: 429,
    });
  }

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ username: identifier }, { email: identifier }],
    },
    include: {
      ...userAccessInclude,
      accounts: { where: { provider: "google" }, select: { id: true } },
    },
  });

  if (!user) {
    await verifyPasswordOrDummy(null, input.password);
    await safelyWriteLoginHistory({
      usernameAttempted: identifier,
      provider: "credentials",
      success: false,
      failureReason: "unknown_user",
      ...meta,
    });
    throw new AppError(INVALID_CREDENTIALS_MESSAGE, {
      code: "INVALID_CREDENTIALS",
      httpStatus: 401,
    });
  }

  if (user.status !== "ACTIVE") {
    await safelyWriteLoginHistory({
      userId: user.id,
      usernameAttempted: identifier,
      provider: "credentials",
      success: false,
      failureReason: "inactive_user",
      ...meta,
    });
    throw new AppError("บัญชีผู้ใช้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ", {
      code: "ACCOUNT_INACTIVE",
      httpStatus: 403,
    });
  }

  if (isLockActive(user.lockedUntil)) {
    await safelyWriteLoginHistory({
      userId: user.id,
      usernameAttempted: identifier,
      provider: "credentials",
      success: false,
      failureReason: "account_locked",
      ...meta,
    });
    throw new AppError("บัญชีถูกล็อกชั่วคราวจากการกรอกรหัสผ่านผิดหลายครั้ง", {
      code: "ACCOUNT_LOCKED",
      httpStatus: 423,
    });
  }

  const passwordValid = await verifyPasswordOrDummy(user.passwordHash, input.password);

  if (!passwordValid) {
    const nextState = applyFailedLoginAttempt({
      failedLoginAttempts: user.failedLoginAttempts,
    });

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: nextState.failedLoginAttempts,
          lockedUntil: nextState.lockedUntil,
        },
      });

      await writeLoginHistory(
        {
          userId: user.id,
          usernameAttempted: identifier,
          provider: "credentials",
          success: false,
          failureReason: nextState.lockedUntil ? "account_locked" : "invalid_password",
          ...meta,
        },
        tx,
      );

      if (nextState.lockedUntil) {
        await writeAudit(
          {
            actorUserId: user.id,
            action: "auth.account.locked",
            entityType: "user",
            entityId: user.id,
            metadata: {
              failedLoginAttempts: nextState.failedLoginAttempts,
              lockedUntil: nextState.lockedUntil.toISOString(),
            },
            ...meta,
          },
          tx,
        );
      }
    });

    throw new AppError(INVALID_CREDENTIALS_MESSAGE, {
      code: "INVALID_CREDENTIALS",
      httpStatus: 401,
    });
  }

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      },
    });

    await writeLoginHistory(
      {
        userId: user.id,
        usernameAttempted: identifier,
        provider: "credentials",
        success: true,
        ...meta,
      },
      tx,
    );

    await writeAudit(
      {
        actorUserId: user.id,
        action: "auth.login.succeeded",
        entityType: "user",
        entityId: user.id,
        metadata: { provider: "credentials" },
        ...meta,
      },
      tx,
    );
  });

  return buildUserAccess(user);
}

function hashIdentifier(identifier: string): string {
  return createHash("sha256").update(identifier).digest("hex").slice(0, 16);
}

// ---------------------------------------------------------------------------
// Google OAuth
// ---------------------------------------------------------------------------

export type GoogleLoginResult = { ok: true; access: UserAccess } | { ok: false; reason: string };

function readConfigList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
}

/**
 * Maps a verified Google identity onto a local user.
 *
 * - Never trusts an unverified email for linking.
 * - Refuses to replace an existing Google link with a different subject.
 * - Auto-provisioning is explicit opt-in and grants the SERVICE_USER role only.
 */
export async function resolveGoogleLogin(
  identity: GoogleIdentity,
  meta: AuthRequestMeta,
): Promise<GoogleLoginResult> {
  if (!identity.providerAccountId) {
    return { ok: false, reason: "missing_subject" };
  }

  const linkedAccount = await prisma.authAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: "google",
        providerAccountId: identity.providerAccountId,
      },
    },
    include: { user: { include: userAccessInclude } },
  });

  const userByEmail = identity.email
    ? await prisma.user.findUnique({
        where: { email: identity.email },
        include: {
          ...userAccessInclude,
          accounts: { where: { provider: "google" }, select: { id: true } },
        },
      })
    : null;

  const decision = decideGoogleAccess(identity, {
    linkedUserId: linkedAccount?.userId ?? null,
    linkedUserStatus: linkedAccount?.user.status ?? null,
    userByEmail: userByEmail ? { id: userByEmail.id, status: userByEmail.status } : null,
    userByEmailHasGoogleLink: (userByEmail?.accounts.length ?? 0) > 0,
    autoProvision: process.env.AUTH_GOOGLE_AUTO_PROVISION === "true",
    allowedDomains: readConfigList(process.env.ALLOWED_EMAIL_DOMAINS),
    allowedEmails: readConfigList(process.env.ALLOWED_EMAILS),
    deniedEmails: readConfigList(process.env.DENIED_EMAILS),
  });

  if (decision.action === "deny") {
    logger.warn(
      {
        reason: decision.reason,
        emailHash: identity.email ? hashIdentifier(identity.email) : null,
      },
      "Google login denied by policy",
    );
    await safelyWriteLoginHistory({
      userId: linkedAccount?.userId ?? userByEmail?.id ?? null,
      usernameAttempted: identity.email,
      provider: "google",
      success: false,
      failureReason: decision.reason,
      ...meta,
    });
    return { ok: false, reason: decision.reason };
  }

  if (decision.action === "login" && linkedAccount) {
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.authAccount.update({
        where: { id: linkedAccount.id },
        data: { lastLoginAt: now, email: identity.email ?? undefined },
      });
      await tx.user.update({ where: { id: linkedAccount.userId }, data: { lastLoginAt: now } });
      await writeLoginHistory(
        {
          userId: linkedAccount.userId,
          usernameAttempted: identity.email,
          provider: "google",
          success: true,
          ...meta,
        },
        tx,
      );
      await writeAudit(
        {
          actorUserId: linkedAccount.userId,
          action: "auth.login.succeeded",
          entityType: "user",
          entityId: linkedAccount.userId,
          metadata: { provider: "google" },
          ...meta,
        },
        tx,
      );
    });

    return { ok: true, access: buildUserAccess(linkedAccount.user) };
  }

  if (decision.action === "link" && userByEmail) {
    const now = new Date();

    try {
      await prisma.$transaction(async (tx) => {
        await tx.authAccount.create({
          data: {
            userId: userByEmail.id,
            provider: "google",
            providerAccountId: identity.providerAccountId,
            email: identity.email,
            emailVerified: true,
            lastLoginAt: now,
          },
        });
        await tx.user.update({
          where: { id: userByEmail.id },
          data: {
            emailVerifiedAt: userByEmail.emailVerifiedAt ?? now,
            lastLoginAt: now,
          },
        });
        await writeLoginHistory(
          {
            userId: userByEmail.id,
            usernameAttempted: identity.email,
            provider: "google",
            success: true,
            ...meta,
          },
          tx,
        );
        await writeAudit(
          {
            actorUserId: userByEmail.id,
            action: "auth.google.linked",
            entityType: "user",
            entityId: userByEmail.id,
            metadata: { provider: "google" },
            ...meta,
          },
          tx,
        );
      });
    } catch (error) {
      // A concurrent first login may have created the link already; re-resolve
      // once so the second request does not fail spuriously.
      if (isUniqueConstraintError(error)) {
        return resolveGoogleLogin(identity, meta);
      }
      throw error;
    }

    return { ok: true, access: buildUserAccess(userByEmail) };
  }

  // decision.action === "provision"
  const role = await prisma.role.findUnique({ where: { code: DEFAULT_OAUTH_ROLE } });
  if (!role) {
    logger.error({ role: DEFAULT_OAUTH_ROLE }, "Default OAuth role is missing; run the seed");
    return { ok: false, reason: "not_provisioned" };
  }

  const now = new Date();
  const displayName = identity.displayName?.trim() || identity.email || "ผู้ใช้ Google";

  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: identity.email,
          emailVerifiedAt: now,
          status: "ACTIVE",
          lastLoginAt: now,
          profile: {
            create: {
              displayName,
              avatarUrl: identity.avatarUrl,
            },
          },
          accounts: {
            create: {
              provider: "google",
              providerAccountId: identity.providerAccountId,
              email: identity.email,
              emailVerified: true,
              lastLoginAt: now,
            },
          },
          roles: {
            create: {
              roleId: role.id,
              scope: "SELF",
            },
          },
        },
        include: userAccessInclude,
      });

      await writeLoginHistory(
        {
          userId: user.id,
          usernameAttempted: identity.email,
          provider: "google",
          success: true,
          ...meta,
        },
        tx,
      );

      await writeAudit(
        {
          actorUserId: user.id,
          action: "auth.google.provisioned",
          entityType: "user",
          entityId: user.id,
          metadata: { provider: "google", role: DEFAULT_OAUTH_ROLE },
          ...meta,
        },
        tx,
      );

      return user;
    });

    return { ok: true, access: buildUserAccess(created) };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return resolveGoogleLogin(identity, meta);
    }
    throw error;
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

/** Safe for the login UI: never exposes whether an account exists. */
export function authErrorMessage(error: unknown): string {
  if (isAppError(error)) {
    if (error.code === "RATE_LIMITED" || error.code === "ACCOUNT_LOCKED") {
      return error.message;
    }
  }

  return INVALID_CREDENTIALS_MESSAGE;
}

export function normalizeGoogleEmail(email: string | null | undefined): string | null {
  return email ? email.trim().toLowerCase() : null;
}

export function normalizeUsernameForLogin(value: string): string {
  return normalizeUsername(value);
}
