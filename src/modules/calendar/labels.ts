/** Thai display names and tag colours. Safe for client and server. */
import type {
  CalendarCategory,
  CalendarVisibility,
  DutyType,
  MaintenanceInterval,
} from "@/generated/prisma/enums";
import type { OccurrenceState } from "@/modules/calendar/recurrence";

export const CATEGORY_LABELS: Readonly<Record<CalendarCategory, string>> = {
  MEETING: "ประชุม",
  TRAINING: "อบรม",
  SERVICE: "บริการ",
  HOLIDAY: "วันหยุด",
  OTHER: "อื่น ๆ",
};

export const VISIBILITY_LABELS: Readonly<Record<CalendarVisibility, string>> = {
  ORGANIZATION: "ทั้งองค์กร",
  DEPARTMENT: "เฉพาะหน่วยงาน",
};

export const DUTY_TYPE_LABELS: Readonly<Record<DutyType, string>> = {
  REGULAR: "เวรในเวลาราชการ",
  AFTER_HOURS: "เวรนอกเวลา",
  HOLIDAY: "เวรวันหยุด",
  ON_CALL: "เวรรอรับแจ้ง",
};

export const INTERVAL_LABELS: Readonly<Record<MaintenanceInterval, string>> = {
  DAY: "วัน",
  WEEK: "สัปดาห์",
  MONTH: "เดือน",
  YEAR: "ปี",
};

export const intervalText = (value: number, unit: MaintenanceInterval): string =>
  `ทุก ${value} ${INTERVAL_LABELS[unit]}`;

export const OCCURRENCE_LABELS: Readonly<Record<OccurrenceState, string>> = {
  COMPLETED_ON_TIME: "เสร็จตามกำหนด",
  COMPLETED_LATE: "เสร็จล่าช้า",
  SKIPPED: "ข้ามรอบ",
  OVERDUE: "เกินกำหนด",
  DUE: "ถึงกำหนด",
  UPCOMING: "ยังไม่ถึงกำหนด",
};

export const OCCURRENCE_COLORS: Readonly<Record<OccurrenceState, string>> = {
  COMPLETED_ON_TIME: "green",
  COMPLETED_LATE: "gold",
  SKIPPED: "default",
  OVERDUE: "red",
  DUE: "blue",
  UPCOMING: "default",
};

export const CALENDAR_TYPE_COLORS = {
  EVENT: "blue",
  DUTY: "purple",
  MAINTENANCE: "orange",
  TASK: "green",
  MILESTONE: "red",
} as const;

export const CALENDAR_TYPE_LABELS = {
  EVENT: "กิจกรรม",
  DUTY: "เวร",
  MAINTENANCE: "บำรุงรักษา",
  TASK: "กำหนดส่งงาน",
  MILESTONE: "เป้าหมายโครงการ",
} as const;
