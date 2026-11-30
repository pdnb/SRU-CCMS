/** Organisation-wide and personal notification settings (ADR-0010 §6). */
import "server-only";
import { z } from "zod";
import type { NotificationCategory } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { NOTIFICATION_CATEGORIES } from "@/modules/notification/catalog";
import {
  auditRecord,
  requireOrganizationWide,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { invalid } from "@/modules/work-management/errors";

export const NOTIFICATION_SETTINGS_KEY = "notifications";

const categoryFlags = z.object({
  TASK: z.boolean(),
  TICKET: z.boolean(),
  WORKLOAD: z.boolean(),
  MAINTENANCE: z.boolean(),
} satisfies Record<NotificationCategory, z.ZodBoolean>);

export const notificationSettingsSchema = z.object({
  emailEnabled: z.boolean(),
  categories: categoryFlags,
  /** How many days ahead tasks and maintenance are announced. */
  dueSoonDays: z.number().int().min(1).max(30),
});

export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  emailEnabled: true,
  categories: { TASK: true, TICKET: true, WORKLOAD: true, MAINTENANCE: true },
  dueSoonDays: 3,
};

type Db = Tx | typeof prisma;

export async function getNotificationSettings(db: Db = prisma): Promise<NotificationSettings> {
  const row = await db.systemSetting.findUnique({ where: { key: NOTIFICATION_SETTINGS_KEY } });
  const parsed = notificationSettingsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_NOTIFICATION_SETTINGS;
}

export async function saveNotificationSettings(
  input: NotificationSettings,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireOrganizationWide(context, "system.settings.manage");
  const parsed = notificationSettingsSchema.safeParse(input);
  if (!parsed.success) {
    throw invalid("INVALID_SETTINGS", "ค่าตั้งค่าการแจ้งเตือนไม่ถูกต้อง (เตือนล่วงหน้า 1–30 วัน)");
  }

  await transaction(async (tx) => {
    const before = await getNotificationSettings(tx);
    const row = await tx.systemSetting.upsert({
      where: { key: NOTIFICATION_SETTINGS_KEY },
      update: { value: parsed.data },
      create: {
        key: NOTIFICATION_SETTINGS_KEY,
        value: parsed.data,
        description: "การตั้งค่าการแจ้งเตือน",
      },
    });
    await auditRecord(tx, actor, "system.settings.updated", "system_setting", row.id, {
      key: NOTIFICATION_SETTINGS_KEY,
      before,
      after: parsed.data,
    });
  });
}

/** A category without a stored choice is on. */
export async function getEmailPreferences(
  userId: string,
): Promise<Record<NotificationCategory, boolean>> {
  const rows = await prisma.notificationPreference.findMany({ where: { userId } });

  return Object.fromEntries(
    NOTIFICATION_CATEGORIES.map((category) => [
      category,
      rows.find((row) => row.category === category)?.emailEnabled ?? true,
    ]),
  ) as Record<NotificationCategory, boolean>;
}

/** Only ever writes the caller's own preferences. */
export async function saveEmailPreferences(
  userId: string,
  choices: Record<NotificationCategory, boolean>,
): Promise<void> {
  await prisma.$transaction(
    NOTIFICATION_CATEGORIES.map((category) =>
      prisma.notificationPreference.upsert({
        where: { userId_category: { userId, category } },
        update: { emailEnabled: choices[category] },
        create: { userId, category, emailEnabled: choices[category] },
      }),
    ),
  );
}
