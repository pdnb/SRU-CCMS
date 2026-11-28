import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { logger } from "@/lib/logger";
import type { AuditListQuery, LoginHistoryQuery } from "@/modules/identity/schemas";

type AuditDb = Pick<Prisma.TransactionClient, "auditLog" | "loginHistory">;

export interface AuditEventInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  changes?: Prisma.InputJsonValue | null;
  metadata?: Prisma.InputJsonValue | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Writes an audit record. Callers that mutate security-relevant data pass the
 * active transaction client so the mutation and its audit entry commit (or roll
 * back) atomically.
 */
export async function writeAudit(event: AuditEventInput, db: AuditDb = prisma): Promise<void> {
  await db.auditLog.create({
    data: {
      actorUserId: event.actorUserId ?? null,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId ?? null,
      changes: event.changes ?? Prisma.JsonNull,
      metadata: event.metadata ?? Prisma.JsonNull,
      ipAddress: event.ipAddress ?? null,
      userAgent: event.userAgent ?? null,
    },
  });
}

/** Audit writes must never break the primary operation after it committed. */
export async function safelyWriteAudit(event: AuditEventInput): Promise<void> {
  try {
    await writeAudit(event);
  } catch (error) {
    logger.error({ err: error, action: event.action }, "Failed to write audit log");
  }
}

export interface LoginHistoryInput {
  userId?: string | null;
  usernameAttempted?: string | null;
  provider: "credentials" | "google";
  success: boolean;
  failureReason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeLoginHistory(
  event: LoginHistoryInput,
  db: AuditDb = prisma,
): Promise<void> {
  await db.loginHistory.create({
    data: {
      userId: event.userId ?? null,
      usernameAttempted: event.usernameAttempted?.slice(0, 320) ?? null,
      provider: event.provider,
      success: event.success,
      failureReason: event.failureReason ?? null,
      ipAddress: event.ipAddress ?? null,
      userAgent: event.userAgent?.slice(0, 512) ?? null,
    },
  });
}

export async function safelyWriteLoginHistory(event: LoginHistoryInput): Promise<void> {
  try {
    await writeLoginHistory(event);
  } catch (error) {
    logger.error({ err: error, provider: event.provider }, "Failed to write login history");
  }
}

export interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  changes: Prisma.JsonValue | null;
  metadata: Prisma.JsonValue | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  actor: {
    id: string;
    username: string | null;
    email: string | null;
    profile: { displayName: string } | null;
  } | null;
}

export interface PaginatedResult<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function listAuditLogs(query: AuditListQuery): Promise<PaginatedResult<AuditLogRow>> {
  const where: Prisma.AuditLogWhereInput = {};

  if (query.action) {
    where.action = { contains: query.action, mode: "insensitive" };
  }

  if (query.q) {
    where.OR = [
      { action: { contains: query.q, mode: "insensitive" } },
      { entityType: { contains: query.q, mode: "insensitive" } },
      { entityId: { contains: query.q, mode: "insensitive" } },
      { actor: { username: { contains: query.q, mode: "insensitive" } } },
      { actor: { email: { contains: query.q, mode: "insensitive" } } },
      { actor: { profile: { displayName: { contains: query.q, mode: "insensitive" } } } },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        actor: {
          select: {
            id: true,
            username: true,
            email: true,
            profile: { select: { displayName: true } },
          },
        },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    rows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export interface LoginHistoryRow {
  id: string;
  usernameAttempted: string | null;
  provider: string;
  success: boolean;
  failureReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  user: { id: string; username: string | null; email: string | null } | null;
}

export async function listLoginHistory(
  query: LoginHistoryQuery,
): Promise<PaginatedResult<LoginHistoryRow>> {
  const where: Prisma.LoginHistoryWhereInput = {};

  if (query.success !== "ALL") {
    where.success = query.success === "SUCCESS";
  }

  if (query.provider !== "ALL") {
    where.provider = query.provider;
  }

  if (query.q) {
    where.OR = [
      { usernameAttempted: { contains: query.q, mode: "insensitive" } },
      { ipAddress: { contains: query.q, mode: "insensitive" } },
      { user: { username: { contains: query.q, mode: "insensitive" } } },
      { user: { email: { contains: query.q, mode: "insensitive" } } },
      { user: { profile: { displayName: { contains: query.q, mode: "insensitive" } } } },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.loginHistory.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        user: { select: { id: true, username: true, email: true } },
      },
    }),
    prisma.loginHistory.count({ where }),
  ]);

  return {
    rows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}
