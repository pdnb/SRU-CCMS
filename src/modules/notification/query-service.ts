/**
 * A user's own notifications. Every query is bound to the caller's user id, so
 * someone else's notification looks exactly like a missing one.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { missing } from "@/modules/work-management/errors";

const notFound = () => missing("NOTIFICATION_NOT_FOUND", "ไม่พบการแจ้งเตือนที่ระบุ");

export const countUnread = (userId: string): Promise<number> =>
  prisma.notification.count({ where: { userId, readAt: null } });

export async function listNotifications(
  userId: string,
  query: { page: number; pageSize: number; unreadOnly?: boolean },
) {
  const where = { userId, ...(query.unreadOnly ? { readAt: null } : {}) };
  const [rows, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.notification.count({ where }),
  ]);
  return { rows, total };
}

/** Marks one notification read and returns where it leads. */
export async function markRead(
  userId: string,
  notificationId: string,
  now: Date = new Date(),
): Promise<{ linkPath: string }> {
  const row = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    select: { linkPath: true, readAt: true },
  });
  if (!row) throw notFound();

  if (!row.readAt) {
    await prisma.notification.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: now },
    });
  }
  return { linkPath: row.linkPath };
}

export async function markAllRead(userId: string, now: Date = new Date()): Promise<number> {
  const { count } = await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: now },
  });
  return count;
}
