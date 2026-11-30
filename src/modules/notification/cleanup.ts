/** Retention: read notifications 90 days, all notifications one year. */
import "server-only";
import { prisma } from "@/lib/db/prisma";

const DAY_MS = 86_400_000;
export const READ_RETENTION_DAYS = 90;
export const RETENTION_DAYS = 365;

export async function purgeOldNotifications(now: Date = new Date()): Promise<number> {
  const before = (days: number) => new Date(now.getTime() - days * DAY_MS);

  const { count } = await prisma.notification.deleteMany({
    where: {
      OR: [
        { readAt: { not: null }, createdAt: { lt: before(READ_RETENTION_DAYS) } },
        { createdAt: { lt: before(RETENTION_DAYS) } },
      ],
      // Never drop mail that is still on its way.
      NOT: { delivery: { is: { status: { in: ["PENDING", "SENDING"] } } } },
    },
  });
  return count;
}
