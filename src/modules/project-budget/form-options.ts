/** Choices for budget forms. Services re-validate every submitted value. */
import "server-only";
import type { Option } from "@/components/common/field-utils";
import { prisma } from "@/lib/db/prisma";
import { collectDescendantIds } from "@/modules/organization/hierarchy";
import { OPEN_PROJECT_STATUSES } from "@/modules/work-management/planning-rules";

export async function fiscalYearOptions(openOnly = false) {
  const years = await prisma.fiscalYear.findMany({
    where: openOnly ? { isClosed: false } : {},
    orderBy: { year: "desc" },
    select: { id: true, year: true, isCurrent: true },
  });

  return years.map((year) => ({
    value: year.id,
    label: `ปีงบประมาณ ${year.year}`,
    isCurrent: year.isCurrent,
  }));
}

export async function categoryOptions(): Promise<Option[]> {
  const rows = await prisma.budgetCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true },
  });
  return rows.map((row) => ({ value: row.id, label: row.name }));
}

/** Open projects of the plan's department and the units below it. */
export async function fundableProjectOptions(departmentId: string): Promise<Option[]> {
  const departments = await prisma.department.findMany({ select: { id: true, parentId: true } });
  const rows = await prisma.project.findMany({
    where: {
      departmentId: { in: [departmentId, ...collectDescendantIds(departmentId, departments)] },
      status: { in: [...OPEN_PROJECT_STATUSES] },
    },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  });
  return rows.map((row) => ({ value: row.id, label: `${row.code} ${row.name}` }));
}
