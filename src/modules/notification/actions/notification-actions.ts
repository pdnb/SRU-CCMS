"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString, toActionError } from "@/modules/identity/actions/action-helpers";
import { getSessionAccess, requireAuth } from "@/modules/identity/session";
import { NOTIFICATION_CATEGORIES } from "@/modules/notification/catalog";
import { retryFailedDelivery } from "@/modules/notification/delivery-service";
import { markAllRead, markRead } from "@/modules/notification/query-service";
import {
  saveEmailPreferences,
  saveNotificationSettings,
} from "@/modules/notification/settings-service";
import { performAction, requireId, workRequest } from "@/modules/work-management/actions/helpers";
import type { NotificationCategory } from "@/generated/prisma/enums";

const SETTINGS = "system.settings.manage";
const LIST = "/notifications";

const readCategories = (formData: FormData) =>
  Object.fromEntries(
    NOTIFICATION_CATEGORIES.map((category) => [category, formBoolean(formData, category)]),
  ) as Record<NotificationCategory, boolean>;

/** Marks the notification read and goes to what it is about. */
export async function openNotificationAction(formData: FormData): Promise<void> {
  const access = await getSessionAccess();
  if (!access) redirect("/login");

  let target = LIST;
  try {
    target = (await markRead(access.id, requireId(formData, "notificationId"))).linkPath;
  } catch (error) {
    toActionError(error, "ไม่สามารถเปิดการแจ้งเตือนได้");
  }

  revalidatePath(LIST, "layout");
  redirect(target);
}

export async function markAllReadAction(): Promise<void> {
  const access = await getSessionAccess();
  if (!access) redirect("/login");

  await markAllRead(access.id);
  revalidatePath(LIST, "layout");
}

export async function saveEmailPreferencesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "บันทึกการรับอีเมลแล้ว",
      failure: "ไม่สามารถบันทึกการตั้งค่าได้",
      paths: () => ["/notifications/settings"],
    },
    async () => {
      // The user id comes from the session only, never from the form.
      const access = await requireAuth();
      await saveEmailPreferences(access.id, readCategories(formData));
    },
  );
}

export async function saveNotificationSettingsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "บันทึกการตั้งค่าแล้ว",
      failure: "ไม่สามารถบันทึกการตั้งค่าได้",
      paths: () => ["/system/settings"],
    },
    async () => {
      const { actor, context } = await workRequest(SETTINGS);
      await saveNotificationSettings(
        {
          emailEnabled: formBoolean(formData, "emailEnabled"),
          categories: readCategories(formData),
          dueSoonDays: Number(formString(formData, "dueSoonDays")),
        },
        actor,
        context,
      );
    },
  );
}

export async function retryDeliveryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "นำกลับเข้าคิวส่งแล้ว",
      failure: "ไม่สามารถสั่งส่งใหม่ได้",
      paths: () => ["/system/settings"],
    },
    async () => {
      const { actor, context } = await workRequest(SETTINGS);
      await retryFailedDelivery(requireId(formData, "deliveryId"), actor, context);
    },
  );
}
