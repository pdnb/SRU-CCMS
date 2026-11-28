import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim().length === 0 ? undefined : value;

export const optionalText = (max: number, message: string) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max, message).optional());

export const uuidSchema = z.uuid("รหัสอ้างอิงไม่ถูกต้อง");

export const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9_]{1,63}$/, "รหัสต้องเป็นตัวพิมพ์ใหญ่ ตัวเลข หรือ _ (2–64 ตัวอักษร)");

export const itemCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{0,63}$/, "รหัสรายการต้องเป็นตัวพิมพ์ใหญ่ ตัวเลข _ หรือ -");

export const fiscalYearCreateSchema = z.object({
  year: z.coerce.number().int().min(2400, "ปี พ.ศ. ไม่ถูกต้อง").max(2700, "ปี พ.ศ. ไม่ถูกต้อง"),
  isCurrent: z.boolean().default(false),
  note: optionalText(500, "หมายเหตุยาวเกินไป"),
});

export const masterDataCategorySchema = z.object({
  code: codeSchema,
  name: z.string().trim().min(2, "ชื่อหมวดหมู่ต้องมีอย่างน้อย 2 ตัวอักษร").max(160),
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  isSystem: z.boolean().default(false),
});

export const masterDataCategoryUpdateSchema = masterDataCategorySchema.extend({
  categoryId: uuidSchema,
});

export const masterDataItemSchema = z.object({
  categoryId: uuidSchema,
  code: itemCodeSchema,
  label: z.string().trim().min(1, "กรุณากรอกชื่อรายการ").max(200),
  value: optionalText(500, "ค่ายาวเกินไป"),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const masterDataItemUpdateSchema = masterDataItemSchema.extend({
  itemId: uuidSchema,
});

export type FiscalYearCreateInput = z.infer<typeof fiscalYearCreateSchema>;
export type MasterDataCategoryInput = z.infer<typeof masterDataCategorySchema>;
export type MasterDataItemInput = z.infer<typeof masterDataItemSchema>;
