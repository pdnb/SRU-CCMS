import type {
  WorkloadDecision,
  WorkloadPeriodStatus,
  WorkloadRecordStatus,
} from "@/generated/prisma/enums";

export const RECORD_STATUS_LABELS: Readonly<Record<WorkloadRecordStatus, string>> = {
  DRAFT: "ร่าง",
  SUBMITTED: "รอตรวจรับ",
  RETURNED: "ส่งกลับแก้ไข",
  VERIFIED: "รับรองแล้ว",
  REJECTED: "ไม่รับรอง",
  CANCELLED: "ยกเลิก",
};

export const RECORD_STATUS_COLORS: Readonly<Record<WorkloadRecordStatus, string>> = {
  DRAFT: "default",
  SUBMITTED: "gold",
  RETURNED: "orange",
  VERIFIED: "green",
  REJECTED: "red",
  CANCELLED: "default",
};

export const PERIOD_STATUS_LABELS: Readonly<Record<WorkloadPeriodStatus, string>> = {
  DRAFT: "ยังไม่เปิด",
  OPEN: "เปิดรับบันทึก",
  CLOSED: "ปิดรับบันทึก",
};

export const DECISION_LABELS: Readonly<Record<WorkloadDecision, string>> = {
  PENDING: "รอตรวจรับ",
  VERIFIED: "รับรอง",
  RETURNED: "ส่งกลับแก้ไข",
  REJECTED: "ไม่รับรอง",
};
