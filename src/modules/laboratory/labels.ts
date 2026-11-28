/** Thai display names and tag colours. Safe for client and server. */
import type { InspectionResult, LabStatus } from "@/generated/prisma/enums";

export const LAB_STATUS_LABELS: Readonly<Record<LabStatus, string>> = {
  ACTIVE: "เปิดใช้งาน",
  MAINTENANCE: "ปิดปรับปรุง",
  CLOSED: "ปิดใช้งาน",
};

export const LAB_STATUS_COLORS: Readonly<Record<LabStatus, string>> = {
  ACTIVE: "green",
  MAINTENANCE: "gold",
  CLOSED: "default",
};

export const INSPECTION_RESULT_LABELS: Readonly<Record<InspectionResult, string>> = {
  PASS: "ผ่าน",
  ISSUES: "พบปัญหาบางส่วน",
  FAIL: "ไม่ผ่าน",
};
