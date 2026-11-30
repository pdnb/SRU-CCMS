/**
 * The email outbox (ADR-0010 §2). PostgreSQL decides what is due and who holds
 * it; queue jobs are only a prompt to try.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { logger } from "@/lib/logger";
import type { Mailer } from "@/lib/mail/mailer";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  auditRecord,
  requireOrganizationWide,
  transaction,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict } from "@/modules/work-management/errors";

export const MAX_DELIVERY_ATTEMPTS = 5;
export const STALE_CLAIM_MS = 5 * 60_000;
/** Wait after the 1st, 2nd, 3rd and 4th failure. */
const BACKOFF_MINUTES = [1, 5, 15, 60];
const MANAGE = "system.settings.manage";

export type DeliveryOutcome = "SENT" | "RETRY" | "FAILED" | "SKIPPED" | "NOT_CLAIMED";

export async function listDueDeliveryIds(
  now: Date = new Date(),
  limit = 200,
): Promise<Array<string>> {
  const rows = await prisma.notificationDelivery.findMany({
    where: { status: "PENDING", nextAttemptAt: { lte: now } },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

/** Like `listDueDeliveryIds`, with the attempt count that makes each job id unique. */
export function listDueDeliveries(now: Date = new Date(), limit = 200) {
  return prisma.notificationDelivery.findMany({
    where: { status: "PENDING", nextAttemptAt: { lte: now } },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, attempts: true },
  });
}

function safeError(error: unknown): string {
  let message = error instanceof Error ? error.message : String(error);
  const password = process.env.SMTP_PASSWORD;
  if (password) message = message.replaceAll(password, "***");
  return message.slice(0, 500);
}

const appLink = (path: string): string =>
  `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}${path}`;

function compose(notification: { title: string; body: string; linkPath: string }) {
  return {
    subject: `[SRU-CCMS] ${notification.title}`,
    text: [
      notification.title,
      notification.body,
      "",
      `เปิดดูในระบบ: ${appLink(notification.linkPath)}`,
      "",
      "อีเมลนี้ส่งโดยระบบอัตโนมัติ ศูนย์คอมพิวเตอร์ มหาวิทยาลัยราชภัฏสุราษฎร์ธานี",
      `ตั้งค่าการรับอีเมล: ${appLink("/notifications/settings")}`,
    ].join("\n"),
  };
}

export async function sendDelivery(
  deliveryId: string,
  mailer: Mailer,
  now: Date = new Date(),
): Promise<DeliveryOutcome> {
  // The conditional update is the lock: only one caller can move PENDING on.
  const claimed = await prisma.notificationDelivery.updateMany({
    where: { id: deliveryId, status: "PENDING", nextAttemptAt: { lte: now } },
    data: { status: "SENDING", lockedAt: now },
  });
  if (claimed.count === 0) return "NOT_CLAIMED";

  const delivery = await prisma.notificationDelivery.findUniqueOrThrow({
    where: { id: deliveryId },
    include: { notification: { include: { user: { select: { email: true, status: true } } } } },
  });
  const { user } = delivery.notification;
  const held = { id: deliveryId, status: "SENDING" as const };

  if (user.status !== "ACTIVE" || !user.email) {
    await prisma.notificationDelivery.updateMany({
      where: held,
      data: { status: "SKIPPED", lockedAt: null },
    });
    return "SKIPPED";
  }

  const attempts = delivery.attempts + 1;
  try {
    await mailer.send({ to: user.email, ...compose(delivery.notification) });
  } catch (error) {
    const exhausted = attempts >= MAX_DELIVERY_ATTEMPTS;
    const wait = BACKOFF_MINUTES[attempts - 1] ?? BACKOFF_MINUTES.at(-1)!;
    const lastError = safeError(error);

    await prisma.notificationDelivery.updateMany({
      where: held,
      data: {
        status: exhausted ? "FAILED" : "PENDING",
        attempts,
        lockedAt: null,
        lastError,
        nextAttemptAt: new Date(now.getTime() + wait * 60_000),
      },
    });
    logger[exhausted ? "error" : "warn"](
      { deliveryId, attempts, error: lastError },
      exhausted ? "Email delivery failed permanently" : "Email delivery failed; will retry",
    );
    return exhausted ? "FAILED" : "RETRY";
  }

  await prisma.notificationDelivery.updateMany({
    where: held,
    data: { status: "SENT", attempts, lockedAt: null, sentAt: now, lastError: null },
  });
  return "SENT";
}

/** Returns work held by a worker that stopped; it counts as an attempt. */
export async function releaseStaleDeliveries(now: Date = new Date()): Promise<number> {
  const stale = {
    status: "SENDING" as const,
    lockedAt: { lt: new Date(now.getTime() - STALE_CLAIM_MS) },
  };
  const lastError = "ผู้ส่งหยุดทำงานระหว่างส่ง";

  const failed = await prisma.notificationDelivery.updateMany({
    where: { ...stale, attempts: { gte: MAX_DELIVERY_ATTEMPTS - 1 } },
    data: { status: "FAILED", attempts: { increment: 1 }, lockedAt: null, lastError },
  });
  const released = await prisma.notificationDelivery.updateMany({
    where: stale,
    data: {
      status: "PENDING",
      attempts: { increment: 1 },
      lockedAt: null,
      lastError,
      nextAttemptAt: now,
    },
  });

  const total = failed.count + released.count;
  if (total > 0) logger.warn({ released: released.count, failed: failed.count }, "Stale claims");
  return total;
}

export async function getDeliveryOverview(context: WorkContext) {
  requireOrganizationWide(context, MANAGE);

  const [groups, failures] = await Promise.all([
    prisma.notificationDelivery.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.notificationDelivery.findMany({
      where: { status: "FAILED" },
      orderBy: { updatedAt: "desc" },
      take: 50,
      include: { notification: { select: { title: true, body: true } } },
    }),
  ]);

  return {
    counts: Object.fromEntries(groups.map((group) => [group.status, group._count._all])) as Partial<
      Record<(typeof groups)[number]["status"], number>
    >,
    failures: failures.map((row) => ({
      id: row.id,
      title: row.notification.title,
      body: row.notification.body,
      attempts: row.attempts,
      lastError: row.lastError,
      updatedAt: row.updatedAt,
    })),
  };
}

export async function retryFailedDelivery(
  deliveryId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireOrganizationWide(context, MANAGE);

  await transaction(async (tx) => {
    const { count } = await tx.notificationDelivery.updateMany({
      where: { id: deliveryId, status: "FAILED" },
      data: { status: "PENDING", attempts: 0, nextAttemptAt: now },
    });
    if (count === 0) {
      throw conflict("DELIVERY_NOT_FAILED", "ส่งใหม่ได้เฉพาะรายการที่ส่งไม่สำเร็จ");
    }
    await auditRecord(tx, actor, "system.email.retried", "notification_delivery", deliveryId);
  });
}
