/** Issuing, revoking and checking API tokens (ADR-0010 §5). */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { consumeRateLimit, hashRateLimitSubject } from "@/lib/security/rate-limit";
import { displayNameOf } from "@/modules/identity/access";
import type { ActorContext } from "@/modules/identity/user-service";
import { API_SCOPES, MAX_TOKEN_DAYS, type ApiScope } from "@/modules/integration/scopes";
import {
  auditRecord,
  requireOrganizationWide,
  transaction,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, denied, invalid, missing } from "@/modules/work-management/errors";
import { userName } from "@/modules/work-management/task-query-service";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

const MANAGE = "system.api_tokens.manage";
const TOKEN_PATTERN = /^sruccms_[A-Za-z0-9_-]{43}$/;
const PREFIX_LENGTH = 14;
const DAY_MS = 86_400_000;

export const API_RATE_LIMIT = { limit: 120, windowSeconds: 60 };
export const API_FAILURE_LIMIT = { limit: 20, windowSeconds: 5 * 60 };

export const hashApiToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

const tokenRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  userId: z.uuid(),
  scopes: z.array(z.enum(API_SCOPES)).min(1),
  expiresInDays: z.number().int().min(1).max(MAX_TOKEN_DAYS),
});

const permissionsOf = (context: WorkContext): Set<string> =>
  new Set(context.grants.flatMap((grant) => grant.permissions));

export async function createApiToken(
  input: { name: string; userId: string; scopes: string[]; expiresInDays: number },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<{ id: string; token: string }> {
  requireOrganizationWide(context, MANAGE);
  const parsed = tokenRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw invalid(
      "INVALID_TOKEN_REQUEST",
      `กรุณาระบุชื่อ เจ้าของ ขอบเขตอย่างน้อยหนึ่งข้อ และอายุ 1–${MAX_TOKEN_DAYS} วัน`,
    );
  }
  const { name, userId, scopes, expiresInDays } = parsed.data;

  const owner = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
  if (owner?.status !== "ACTIVE") {
    throw conflict("TOKEN_OWNER_UNAVAILABLE", "ออกโทเค็นได้เฉพาะบัญชีที่เปิดใช้งาน");
  }

  // A token acts as its owner, so issuing one must not hand the issuer more power.
  const mine = permissionsOf(context);
  const theirs = permissionsOf(await loadWorkContext(userId));
  if ([...theirs].some((permission) => !mine.has(permission))) {
    throw denied("TOKEN_OWNER_TOO_PRIVILEGED", "ออกโทเค็นให้บัญชีที่มีสิทธิ์มากกว่าคุณไม่ได้");
  }

  const token = `sruccms_${randomBytes(32).toString("base64url")}`;
  const id = await transaction(async (tx) => {
    const row = await tx.apiToken.create({
      data: {
        name,
        userId,
        scopes: [...new Set(scopes)],
        tokenHash: hashApiToken(token),
        prefix: token.slice(0, PREFIX_LENGTH),
        expiresAt: new Date(now.getTime() + expiresInDays * DAY_MS),
        createdById: actor.actorUserId,
        createdAt: now,
      },
    });
    await auditRecord(tx, actor, "system.api_token.created", "api_token", row.id, {
      name,
      ownerUserId: userId,
      scopes: row.scopes,
      expiresAt: row.expiresAt.toISOString(),
    });
    return row.id;
  });

  return { id, token };
}

export async function revokeApiToken(
  tokenId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireOrganizationWide(context, MANAGE);

  await transaction(async (tx) => {
    const { count } = await tx.apiToken.updateMany({
      where: { id: tokenId, revokedAt: null },
      data: { revokedAt: now, revokedById: actor.actorUserId },
    });
    if (count === 0) throw missing("TOKEN_NOT_FOUND", "ไม่พบโทเค็น หรือถูกเพิกถอนแล้ว");
    await auditRecord(tx, actor, "system.api_token.revoked", "api_token", tokenId);
  });
}

/** Never selects the hash. */
export async function listApiTokens(context: WorkContext, now: Date = new Date()) {
  requireOrganizationWide(context, MANAGE);

  const rows = await prisma.apiToken.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      id: true,
      name: true,
      prefix: true,
      scopes: true,
      expiresAt: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
      user: userName,
    },
  });

  return rows.map(({ user, ...row }) => ({
    ...row,
    ownerName: displayNameOf(user),
    state: row.revokedAt ? "REVOKED" : row.expiresAt <= now ? "EXPIRED" : "ACTIVE",
  }));
}

export class ApiRateLimitError extends AppError {
  constructor(readonly retryAfterSeconds: number) {
    super("เรียกใช้งานถี่เกินกำหนด กรุณารอแล้วลองใหม่", {
      code: "RATE_LIMITED",
      httpStatus: 429,
    });
  }
}

const unauthorized = () =>
  new AppError("โทเค็นไม่ถูกต้องหรือใช้ไม่ได้แล้ว", {
    code: "UNAUTHENTICATED",
    httpStatus: 401,
  });

/** Counts a rejected credential against the address before saying no. */
async function reject(ipAddress: string | null): Promise<never> {
  const failures = await consumeRateLimit(
    `ratelimit:api:fail:${hashRateLimitSubject(ipAddress ?? "unknown")}`,
    API_FAILURE_LIMIT.limit,
    API_FAILURE_LIMIT.windowSeconds,
  );
  if (!failures.allowed) throw new ApiRateLimitError(failures.retryAfterSeconds);
  throw unauthorized();
}

export interface ApiPrincipal {
  userId: string;
  scopes: readonly string[];
  actor: ActorContext;
  /** The owner's authority as it is now, re-read on every request. */
  context: WorkContext;
}

export async function authenticateApiToken(
  authorization: string | null,
  required: ApiScope,
  meta: { ipAddress: string | null; userAgent: string | null },
  now: Date = new Date(),
): Promise<ApiPrincipal> {
  const token = /^Bearer (\S+)$/.exec(authorization ?? "")?.[1];
  if (!token || !TOKEN_PATTERN.test(token)) return reject(meta.ipAddress);

  const row = await prisma.apiToken.findUnique({
    where: { tokenHash: hashApiToken(token) },
    include: { user: { select: { status: true } } },
  });
  if (!row || row.revokedAt || row.expiresAt <= now || row.user.status !== "ACTIVE") {
    return reject(meta.ipAddress);
  }

  const usage = await consumeRateLimit(
    `ratelimit:api:token:${row.id}`,
    API_RATE_LIMIT.limit,
    API_RATE_LIMIT.windowSeconds,
  );
  if (!usage.allowed) throw new ApiRateLimitError(usage.retryAfterSeconds);

  if (!row.scopes.includes(required)) {
    throw denied("INSUFFICIENT_SCOPE", `โทเค็นนี้ไม่มีขอบเขต ${required}`);
  }

  // Written at most once a minute: enough to spot unused tokens.
  await prisma.apiToken.updateMany({
    where: {
      id: row.id,
      OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(now.getTime() - 60_000) } }],
    },
    data: { lastUsedAt: now },
  });

  return {
    userId: row.userId,
    scopes: row.scopes,
    actor: { actorUserId: row.userId, ...meta },
    context: await loadWorkContext(row.userId),
  };
}
