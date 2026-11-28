/** Zod building blocks shared by the Phase 5 modules. */
import { z } from "zod";
import { uuidSchema } from "@/modules/organization/schemas";

const blankToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim().length === 0 ? undefined : value;

export const optionalId = z.preprocess(blankToUndefined, uuidSchema.optional());

export const requiredText = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label}ต้องมีอย่างน้อย ${min} ตัวอักษร`)
    .max(max, `${label}ยาวเกิน ${max.toLocaleString("en-US")} ตัวอักษร`);

/** Date-only input; rejects days that do not exist instead of rolling over. */
export const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ต้องเป็น YYYY-MM-DD")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, "ไม่มีวันที่นี้ในปฏิทิน")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

export const optionalDate = z.preprocess(blankToUndefined, calendarDate.optional());

/** `datetime-local` input, always meaning Asia/Bangkok (UTC+7, no DST). */
export const bangkokDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "กรุณาระบุวันและเวลา")
  .refine((value) => {
    const parsed = new Date(`${value}:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, "ไม่มีวันหรือเวลานี้")
  .transform((value) => new Date(`${value}:00+07:00`));

/** Money stays a decimal string so no precision is lost to floating point. */
export const optionalMoney = z.preprocess(
  (value) => blankToUndefined(typeof value === "string" ? value.replaceAll(",", "") : value),
  z
    .string()
    .trim()
    .regex(/^\d{1,12}(\.\d{1,2})?$/, "จำนวนเงินต้องไม่ติดลบ และมีทศนิยมไม่เกิน 2 ตำแหน่ง")
    .optional(),
);

// List query parameters come from the URL, so every field falls back safely.
export const listParams = {
  page: z.coerce.number().int().min(1).max(100_000).default(1).catch(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20).catch(20),
  q: z.string().trim().max(160).optional().catch(undefined),
  order: z.enum(["asc", "desc"]).default("desc").catch("desc"),
};

export const idParam = optionalId.catch(undefined);

export function pageResult<T>(rows: T[], total: number, query: { page: number; pageSize: number }) {
  return {
    rows,
    total,
    page: query.page,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export const pageWindow = (query: { page: number; pageSize: number }) => ({
  skip: (query.page - 1) * query.pageSize,
  take: query.pageSize,
});
