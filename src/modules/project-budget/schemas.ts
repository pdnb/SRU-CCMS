import { z } from "zod";
import { BudgetPlanStatus, FundingSource } from "@/generated/prisma/enums";
import { codeSchema, optionalText, uuidSchema } from "@/modules/organization/schemas";
import {
  calendarDate,
  idParam,
  listParams,
  optionalDate,
  optionalId,
  requiredText,
} from "@/modules/service-shared/schemas";

/** A positive amount kept as a decimal string; thousands separators allowed. */
export const positiveMoney = z.preprocess(
  (value) => (typeof value === "string" ? value.replaceAll(",", "").trim() : value),
  z
    .string("กรุณาระบุจำนวนเงิน")
    .regex(/^\d{1,12}(\.\d{1,2})?$/, "จำนวนเงินต้องเป็นตัวเลข มีทศนิยมไม่เกิน 2 ตำแหน่ง")
    .refine((value) => /[1-9]/.test(value), "จำนวนเงินต้องมากกว่า 0"),
);

const optionalPositiveMoney = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  positiveMoney.optional(),
);

export const budgetCategorySchema = z.object({
  code: codeSchema,
  name: requiredText(2, 160, "ชื่อหมวด"),
  sortOrder: z.coerce.number().int().min(0).max(9999),
  isActive: z.boolean(),
});

export const budgetPlanSchema = z.object({
  code: codeSchema,
  name: requiredText(3, 200, "ชื่อแผน"),
  fiscalYearId: uuidSchema,
  departmentId: uuidSchema,
  fundingSource: z.enum(FundingSource, "แหล่งเงินไม่ถูกต้อง"),
  fundingSourceName: optionalText(160, "ชื่อแหล่งเงินยาวเกินไป"),
  totalAmount: positiveMoney,
  note: optionalText(2000, "หมายเหตุยาวเกิน 2,000 ตัวอักษร"),
});

export const budgetPlanStatusSchema = z.enum(BudgetPlanStatus);

const itemFields = {
  categoryId: uuidSchema,
  projectId: optionalId,
  name: requiredText(2, 200, "ชื่อรายการ"),
};

export const budgetItemSchema = z.object(itemFields);

export const newBudgetItemSchema = z.object({
  ...itemFields,
  initialAmount: optionalPositiveMoney,
});

const reason = requiredText(2, 500, "รายละเอียด");

export const allocationSchema = z.object({ amount: positiveMoney, description: reason });

export const transferSchema = z.object({
  fromItemId: uuidSchema,
  toItemId: uuidSchema,
  amount: positiveMoney,
  description: reason,
});

export const expenditureSchema = z.object({
  amount: positiveMoney,
  transactionDate: calendarDate,
  documentNo: requiredText(1, 64, "เลขที่เอกสาร"),
  description: reason,
});

export const reversalSchema = z.object({ reason });

export const budgetPlanListQuerySchema = z.object({
  ...listParams,
  fiscalYearId: idParam,
  departmentId: idParam,
  fundingSource: z
    .enum(["ALL", ...Object.values(FundingSource)])
    .default("ALL")
    .catch("ALL"),
  status: z
    .enum(["ALL", ...Object.values(BudgetPlanStatus)])
    .default("ALL")
    .catch("ALL"),
  sort: z
    .enum(["createdAt", "code", "name", "totalAmount"])
    .default("createdAt")
    .catch("createdAt"),
});

export type BudgetCategoryInput = z.infer<typeof budgetCategorySchema>;
export type BudgetPlanInput = z.output<typeof budgetPlanSchema>;
export type BudgetItemInput = z.output<typeof budgetItemSchema>;
export type NewBudgetItemInput = z.output<typeof newBudgetItemSchema>;
export type BudgetPlanListQuery = z.infer<typeof budgetPlanListQuerySchema>;

// Project planning ------------------------------------------------------------

export const objectiveSchema = optionalText(2000, "วัตถุประสงค์ยาวเกิน 2,000 ตัวอักษร");

export const milestoneSchema = z.object({
  name: requiredText(2, 200, "ชื่อเป้าหมาย"),
  dueDate: calendarDate,
  completedOn: optionalDate,
});

const longText = optionalText(5000, "ข้อความยาวเกิน 5,000 ตัวอักษร");

export const projectResultSchema = z.object({
  summary: requiredText(3, 5000, "สรุปผล"),
  outputs: longText,
  problems: longText,
  recommendations: longText,
});

export interface MilestoneInput {
  name: string;
  dueDate: Date;
  completedOn?: Date;
}

export interface ProjectResultInput {
  summary: string;
  outputs?: string;
  problems?: string;
  recommendations?: string;
}
