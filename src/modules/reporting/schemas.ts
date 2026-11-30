/**
 * Report filters. The screen and the export parse the query with this one
 * function. Unlike list pages, an invalid value is an error: silently dropping
 * it would produce a report that does not match what was asked for.
 */
import { z } from "zod";
import { uuidSchema } from "@/modules/organization/schemas";
import { invalid } from "@/modules/work-management/errors";

const filtersSchema = z.object({
  fiscalYearId: uuidSchema,
  departmentId: uuidSchema.optional(),
  periodId: uuidSchema.optional(),
  status: z.string().max(40).optional(),
  sort: z.string().max(40).optional(),
  order: z.enum(["asc", "desc"]).default("asc"),
});

export type ReportFilters = z.output<typeof filtersSchema>;

export function parseReportFilters(input: Readonly<Record<string, unknown>>): ReportFilters {
  // An empty form field means "not selected".
  const selected = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== ""));
  const parsed = filtersSchema.safeParse(selected);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path.join(".");
    throw invalid(
      "VALIDATION_ERROR",
      field === "fiscalYearId" ? "กรุณาเลือกปีงบประมาณ" : `ตัวกรองรายงานไม่ถูกต้อง (${field})`,
    );
  }
  return parsed.data;
}
