/** What every report is cut by: a fiscal year and, optionally, a unit. */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { formatThaiDate } from "@/lib/datetime/format";
import { departmentSubtree } from "@/modules/organization/subtree";
import { fiscalWindow, type DateWindow } from "@/modules/reporting/period";
import type { ReportFilters } from "@/modules/reporting/schemas";
import type { LabelledValue } from "@/modules/reporting/model";
import { invalid } from "@/modules/work-management/errors";

export interface ReportScope {
  fiscalYear: { id: string; year: number; startDate: Date; endDate: Date };
  window: DateWindow;
  /** `null` leaves the unit open; module visibility still applies. */
  departmentIds: string[] | null;
  /** The year and unit, as shown to the reader. */
  labels: LabelledValue[];
}

export const unknownFilter = (what: string) =>
  invalid("INVALID_FILTER", `ไม่พบ${what}ที่เลือกเป็นตัวกรอง`);

export async function resolveReportScope(filters: ReportFilters): Promise<ReportScope> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: filters.fiscalYearId } });
  if (!fiscalYear) throw unknownFilter("ปีงบประมาณ");

  const labels: LabelledValue[] = [
    {
      label: "ปีงบประมาณ",
      value: `${fiscalYear.year} (${formatThaiDate(fiscalYear.startDate)} – ${formatThaiDate(fiscalYear.endDate)})`,
    },
  ];
  let departmentIds: string[] | null = null;
  if (filters.departmentId) {
    const department = await prisma.department.findUnique({
      where: { id: filters.departmentId },
    });
    if (!department) throw unknownFilter("หน่วยงาน");
    departmentIds = await departmentSubtree(department.id);
    labels.push({ label: "หน่วยงาน", value: `${department.name} (รวมหน่วยย่อย)` });
  } else {
    labels.push({ label: "หน่วยงาน", value: "ทุกหน่วยงานที่มีสิทธิ์เห็น" });
  }

  return {
    fiscalYear,
    window: fiscalWindow(fiscalYear),
    departmentIds,
    labels,
  };
}

export const inUnit = (departmentIds: string[] | null) =>
  departmentIds ? { departmentId: { in: departmentIds } } : {};
