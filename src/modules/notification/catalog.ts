/** Notification categories and types. Pure: shared by services and pages. */
import type { NotificationCategory, NotificationType } from "@/generated/prisma/enums";

export const NOTIFICATION_CATEGORIES = [
  "TASK",
  "TICKET",
  "WORKLOAD",
  "MAINTENANCE",
] as const satisfies readonly NotificationCategory[];

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  TASK: "งานและภารกิจ",
  TICKET: "แจ้งปัญหา (Helpdesk)",
  WORKLOAD: "ภาระงานบุคลากร",
  MAINTENANCE: "บำรุงรักษาเชิงป้องกัน",
};

/** Every type name starts with its category. */
export const categoryOf = (type: NotificationType): NotificationCategory =>
  type.slice(0, type.indexOf("_")) as NotificationCategory;
