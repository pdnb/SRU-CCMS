import { z } from "zod";
import { WorkloadPeriodStatus, WorkloadRecordStatus } from "@/generated/prisma/enums";
import { codeSchema, optionalText, uuidSchema } from "@/modules/organization/schemas";
import { calendarDate, idParam, listParams, requiredText } from "@/modules/service-shared/schemas";

const sortOrder = z.coerce.number().int().min(0).max(9999);

const level = {
  code: codeSchema,
  name: requiredText(2, 200, "ชื่อ"),
  sortOrder,
  isActive: z.boolean(),
};

export const workloadCategorySchema = z.object(level);
export const workloadGroupSchema = z.object({ ...level, categoryId: uuidSchema });

export const workloadItemSchema = z.object({
  ...level,
  groupId: uuidSchema,
  description: optionalText(1000, "คำอธิบายยาวเกิน 1,000 ตัวอักษร"),
  unitName: requiredText(1, 64, "หน่วยนับ"),
  scorePerUnit: z
    .string("กรุณาระบุค่าภาระงานต่อหน่วย")
    .trim()
    .regex(/^\d{1,6}(\.\d{1,2})?$/, "ค่าภาระงานต้องไม่ติดลบ มีทศนิยมไม่เกิน 2 ตำแหน่ง"),
  minEvidenceCount: z.coerce
    .number()
    .int()
    .min(0, "จำนวนหลักฐานต้องไม่ติดลบ")
    .max(10, "กำหนดหลักฐานขั้นต่ำได้ไม่เกิน 10 ไฟล์"),
});

export const workloadPeriodSchema = z.object({
  code: codeSchema,
  name: requiredText(2, 200, "ชื่อรอบ"),
  fiscalYearId: uuidSchema,
  startDate: calendarDate,
  endDate: calendarDate,
});

export const periodStatusSchema = z.enum(WorkloadPeriodStatus);

export const workloadRecordSchema = z.object({
  periodId: uuidSchema,
  itemId: uuidSchema,
  activityDate: calendarDate,
  title: requiredText(3, 200, "ชื่องาน"),
  description: optionalText(2000, "รายละเอียดยาวเกิน 2,000 ตัวอักษร"),
  quantity: z
    .string("กรุณาระบุปริมาณ")
    .trim()
    .regex(/^\d{1,6}(\.\d{1,2})?$/, "ปริมาณต้องเป็นตัวเลข มีทศนิยมไม่เกิน 2 ตำแหน่ง")
    .refine((value) => /[1-9]/.test(value), "ปริมาณต้องมากกว่า 0"),
});

export const workloadDecisionSchema = z.object({
  approvalId: uuidSchema,
  decision: z.enum(["VERIFY", "RETURN", "REJECT"], "กรุณาเลือกผลการตรวจ"),
  comment: optionalText(2000, "ความเห็นยาวเกิน 2,000 ตัวอักษร"),
});

export const recordListQuerySchema = z.object({
  ...listParams,
  periodId: idParam,
  personnelId: idParam,
  departmentId: idParam,
  /** "1" limits the list to the viewer's own records. */
  mine: z.literal("1").optional().catch(undefined),
  status: z
    .enum(["ALL", ...Object.values(WorkloadRecordStatus)])
    .default("ALL")
    .catch("ALL"),
  sort: z
    .enum(["activityDate", "createdAt", "totalScore", "title"])
    .default("activityDate")
    .catch("activityDate"),
});

export type WorkloadCategoryInput = z.output<typeof workloadCategorySchema>;
export type WorkloadGroupInput = z.output<typeof workloadGroupSchema>;
export type WorkloadItemInput = z.output<typeof workloadItemSchema>;
export type WorkloadPeriodInput = z.output<typeof workloadPeriodSchema>;
export type WorkloadRecordInput = z.output<typeof workloadRecordSchema>;
export type WorkloadDecisionInput = z.output<typeof workloadDecisionSchema>;
export type RecordListQuery = z.infer<typeof recordListQuerySchema>;
