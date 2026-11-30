/**
 * The only writer of notifications (ADR-0010 §1–2). Call it with the
 * transaction that makes the change, so both commit or neither does.
 */
import "server-only";
import type { NotificationType } from "@/generated/prisma/enums";
import { getMailConfig } from "@/lib/mail/config";
import { categoryOf } from "@/modules/notification/catalog";
import { getNotificationSettings } from "@/modules/notification/settings-service";
import type { Tx } from "@/modules/service-shared/records";

export interface NotificationEvent {
  type: NotificationType;
  recipients: readonly string[];
  /** The person who caused it is never told. `null` for scheduled reminders. */
  actorUserId: string | null;
  title: string;
  /** A record number and subject only: never notes, comments or reasons. */
  body: string;
  linkPath: string;
  entityType: string;
  entityId: string;
  /** Makes a reminder unique per record, recipient and this value. */
  dedupe?: string;
}

const clip = (value: string, length: number): string =>
  value.length > length ? `${value.slice(0, length - 1)}…` : value;

/** Returns how many notifications were created. */
export async function notify(
  tx: Tx,
  event: NotificationEvent,
  now: Date = new Date(),
): Promise<number> {
  const ids = [...new Set(event.recipients)].filter((id) => id !== event.actorUserId);
  if (ids.length === 0) return 0;

  const category = categoryOf(event.type);
  const users = await tx.user.findMany({
    where: { id: { in: ids }, status: "ACTIVE" },
    select: {
      id: true,
      email: true,
      notificationPreferences: { where: { category }, select: { emailEnabled: true } },
    },
  });
  if (users.length === 0) return 0;

  const created = await tx.notification.createManyAndReturn({
    data: users.map((user) => ({
      userId: user.id,
      type: event.type,
      category,
      title: clip(event.title, 200),
      body: clip(event.body, 500),
      linkPath: event.linkPath,
      entityType: event.entityType,
      entityId: event.entityId,
      dedupeKey: event.dedupe ? `${event.type}:${event.entityId}:${user.id}:${event.dedupe}` : null,
      createdAt: now,
    })),
    skipDuplicates: true,
    select: { id: true, userId: true },
  });
  if (created.length === 0 || !getMailConfig()) return created.length;

  const settings = await getNotificationSettings(tx);
  if (!settings.emailEnabled || !settings.categories[category]) return created.length;

  const mailable = new Set(
    users
      .filter((user) => user.email && user.notificationPreferences[0]?.emailEnabled !== false)
      .map((user) => user.id),
  );
  await tx.notificationDelivery.createMany({
    data: created
      .filter((row) => mailable.has(row.userId))
      .map((row) => ({ notificationId: row.id, nextAttemptAt: now })),
  });

  return created.length;
}
