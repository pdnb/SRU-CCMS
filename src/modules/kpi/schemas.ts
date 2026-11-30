import { z } from "zod";
import { KpiDataSource, KpiDirection, KpiPeriodStatus } from "@/generated/prisma/enums";
import { codeSchema, optionalText, uuidSchema } from "@/modules/organization/schemas";
import { calendarDate, idParam, optionalId, requiredText } from "@/modules/service-shared/schemas";

const decimalText = (label: string) =>
  z
    .string(`กรุณาระบุ${label}`)
    .trim()
    .regex(/^\d{1,12}(\.\d{1,2})?$/, `${label}ต้องเป็นตัวเลขไม่ติดลบ ทศนิยมไม่เกิน 2 ตำแหน่ง`);

/** Thousands separators are accepted; the value stays a string. */
const kpiValue = (label: string) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.replaceAll(",", "").trim() : value),
    decimalText(label),
  );

const optionalKpiValue = (label: string) =>
  z.preprocess((value) => {
    if (typeof value !== "string") return value;
    const cleaned = value.replaceAll(",", "").trim();
    return cleaned === "" ? undefined : cleaned;
  }, decimalText(label).optional());

export const kpiCategorySchema = z.object({
  code: codeSchema,
  name: requiredText(2, 160, "ชื่อหมวด"),
  sortOrder: z.coerce.number().int().min(0).max(9999),
  isActive: z.boolean(),
});

export const kpiDefinitionSchema = z.object({
  code: codeSchema,
  name: requiredText(3, 200, "ชื่อตัวชี้วัด"),
  description: optionalText(2000, "คำอธิบายยาวเกิน 2,000 ตัวอักษร"),
  categoryId: uuidSchema,
  unitName: requiredText(1, 40, "หน่วยนับ"),
  direction: z.enum(KpiDirection, "กรุณาเลือกทิศทาง"),
  dataSource: z.enum(KpiDataSource, "กรุณาเลือกแหล่งข้อมูล"),
  isActive: z.boolean(),
});

export const kpiPeriodSchema = z.object({
  code: codeSchema,
  name: requiredText(2, 160, "ชื่อรอบ"),
  fiscalYearId: uuidSchema,
  startDate: calendarDate,
  endDate: calendarDate,
});

export const kpiPeriodStatusSchema = z.enum(KpiPeriodStatus);

const targetValues = {
  targetValue: kpiValue("ค่าเป้าหมาย"),
  warningValue: optionalKpiValue("ค่าเตือน"),
  note: optionalText(1000, "หมายเหตุยาวเกิน 1,000 ตัวอักษร"),
};

export const kpiTargetSchema = z.object({
  definitionId: z.uuid("กรุณาเลือกตัวชี้วัด"),
  periodId: z.uuid("กรุณาเลือกรอบรายงาน"),
  departmentId: optionalId,
  ...targetValues,
});

export const kpiTargetChangeSchema = z.object(targetValues);

export const kpiResultSchema = z.object({
  actualValue: kpiValue("ผล"),
  note: optionalText(2000, "หมายเหตุยาวเกิน 2,000 ตัวอักษร"),
});

export const kpiListSchema = z.object({
  fiscalYearId: idParam,
  periodId: idParam,
  departmentId: idParam,
});
