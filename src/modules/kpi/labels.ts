/** Thai display names and tag colours. Safe for client and server. */
import type { KpiDataSource, KpiDirection, KpiPeriodStatus } from "@/generated/prisma/enums";
import type { KpiStatus, ValueBasis } from "@/modules/kpi/rules";

export const DIRECTION_LABELS: Readonly<Record<KpiDirection, string>> = {
  HIGHER_IS_BETTER: "ค่ายิ่งสูงยิ่งดี",
  LOWER_IS_BETTER: "ค่ายิ่งต่ำยิ่งดี",
};

export const DATA_SOURCE_LABELS: Readonly<Record<KpiDataSource, string>> = {
  MANUAL: "กรอกผลเอง",
  TASK_ON_TIME_RATE: "ร้อยละงานเสร็จตามกำหนด",
  TASKS_COMPLETED: "จำนวนงานที่เสร็จ",
  TICKET_SLA_RATE: "ร้อยละเรื่องบริการแก้ทัน SLA",
  TICKETS_RESOLVED: "จำนวนเรื่องบริการที่แก้ไข",
  TICKET_SATISFACTION: "คะแนนความพึงพอใจเฉลี่ย",
  PM_COMPLETION_RATE: "ร้อยละบำรุงรักษาเชิงป้องกันตามกำหนด",
};

export const KPI_PERIOD_STATUS_LABELS: Readonly<Record<KpiPeriodStatus, string>> = {
  DRAFT: "ร่าง",
  OPEN: "เปิดใช้งาน",
  CLOSED: "ปิดรอบ",
};

export const KPI_STATUS_LABELS: Readonly<Record<KpiStatus, string>> = {
  ACHIEVED: "บรรลุเป้า",
  NEAR: "ใกล้เป้า",
  MISSED: "ไม่บรรลุ",
  NO_DATA: "ไม่มีข้อมูล",
};

export const KPI_STATUS_COLORS: Readonly<Record<KpiStatus, string>> = {
  ACHIEVED: "green",
  NEAR: "gold",
  MISSED: "red",
  NO_DATA: "default",
};

export const BASIS_LABELS: Readonly<Record<ValueBasis, string>> = {
  CONFIRMED: "ยืนยันแล้ว",
  LIVE: "คำนวณจากข้อมูลล่าสุด",
  DRAFT: "ร่าง ยังไม่ยืนยัน",
  NONE: "—",
};

export const ORGANIZATION_WIDE = "ทั้งองค์กร";
