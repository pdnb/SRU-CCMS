import type {
  BudgetPlanStatus,
  BudgetTransactionType,
  FundingSource,
} from "@/generated/prisma/enums";

export const FUNDING_SOURCE_LABELS: Readonly<Record<FundingSource, string>> = {
  GOVERNMENT: "งบประมาณแผ่นดิน",
  REVENUE: "เงินรายได้มหาวิทยาลัย",
  OTHER: "แหล่งเงินอื่น",
};

export const BUDGET_PLAN_STATUS_LABELS: Readonly<Record<BudgetPlanStatus, string>> = {
  DRAFT: "ร่างแผน",
  ACTIVE: "ใช้งาน",
  CLOSED: "ปิดแผน",
  CANCELLED: "ยกเลิก",
};

export const BUDGET_PLAN_STATUS_COLORS: Readonly<Record<BudgetPlanStatus, string>> = {
  DRAFT: "default",
  ACTIVE: "green",
  CLOSED: "blue",
  CANCELLED: "red",
};

export const TRANSACTION_TYPE_LABELS: Readonly<Record<BudgetTransactionType, string>> = {
  ALLOCATION: "จัดสรร",
  REDUCTION: "ลดการจัดสรร",
  TRANSFER_IN: "รับโอน",
  TRANSFER_OUT: "โอนออก",
  EXPENDITURE: "เบิกจ่าย",
  REVERSAL: "ยกเลิกการเบิกจ่าย",
};

export const BUDGET_ACTIVITY_LABELS: Readonly<Record<string, string>> = {
  "budget.plan.created": "สร้างแผนงบประมาณ",
  "budget.plan.updated": "แก้ไขข้อมูลแผน",
  "budget.plan.status_changed": "เปลี่ยนสถานะแผน",
  "budget.item.created": "เพิ่มรายการงบประมาณ",
  "budget.item.updated": "แก้ไขรายการงบประมาณ",
  "budget.allocation.added": "จัดสรรเพิ่ม",
  "budget.allocation.reduced": "ลดการจัดสรร",
  "budget.allocation.transferred": "โอนงบระหว่างรายการ",
  "budget.expenditure.recorded": "บันทึกการเบิกจ่าย",
  "budget.expenditure.reversed": "ยกเลิกการเบิกจ่าย",
};
