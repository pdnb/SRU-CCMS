/**
 * Reports by evaluation period and by person (ADR-0008 §9). Every figure comes
 * only from records the viewer is allowed to see; only verified work is a result.
 */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { visibleRecordWhere } from "@/modules/personnel-workload/access";
import { requireWorkloadAccess } from "@/modules/personnel-workload/query-service";
import { summarizeRecords, workloadTotals } from "@/modules/personnel-workload/rules";
import { scopeFor, type WorkContext } from "@/modules/work-management/access";
import { missing } from "@/modules/work-management/errors";

const reportNotFound = () => missing("REPORT_NOT_FOUND", "ไม่พบข้อมูลรายงานที่ระบุ");

async function findPeriod(periodId: string) {
  const period = await prisma.workloadPeriod.findUnique({
    where: { id: periodId },
    include: { fiscalYear: { select: { year: true } } },
  });
  if (!period) throw reportNotFound();

  return {
    id: period.id,
    code: period.code,
    name: period.name,
    status: period.status,
    startDate: period.startDate,
    endDate: period.endDate,
    fiscalYear: period.fiscalYear.year,
  };
}

const visibleIn = (
  context: WorkContext,
  extra: Prisma.WorkloadRecordWhereInput,
): Prisma.WorkloadRecordWhereInput => ({ AND: [visibleRecordWhere(context), extra] });

/** Whether the viewer's read scope reaches a person who has nothing to show. */
function readsPerson(
  context: WorkContext,
  person: {
    assignments: Array<{ departmentId: string }>;
    teamMemberships: Array<{ teamId: string }>;
  },
): boolean {
  switch (scopeFor(context, "workload.records.read")) {
    case "ALL":
      return true;
    case "DEPARTMENT":
      return person.assignments.some((row) => context.departmentIds.includes(row.departmentId));
    case "TEAM":
      return person.teamMemberships.some((row) => context.ledTeamIds.includes(row.teamId));
    default:
      return false;
  }
}

export async function getPersonReport(periodId: string, personnelId: string, context: WorkContext) {
  requireWorkloadAccess(context);
  const period = await findPeriod(periodId);
  const [person, records] = await Promise.all([
    prisma.personnel.findUnique({
      where: { id: personnelId },
      select: {
        id: true,
        displayName: true,
        employeeCode: true,
        assignments: { where: { endDate: null }, select: { departmentId: true } },
        teamMemberships: { where: { endDate: null }, select: { teamId: true } },
      },
    }),
    prisma.workloadRecord.findMany({
      where: visibleIn(context, { periodId, personnelId, status: { not: "CANCELLED" } }),
      orderBy: [{ activityDate: "asc" }, { id: "asc" }],
    }),
  ]);
  const own = context.selfPersonnelId === personnelId;
  if (!person || (!own && records.length === 0 && !readsPerson(context, person))) {
    throw reportNotFound();
  }

  return {
    period,
    person: { id: person.id, displayName: person.displayName, employeeCode: person.employeeCode },
    summary: summarizeRecords(records),
    records: records.map((record) => ({
      id: record.id,
      title: record.title,
      itemName: record.itemName,
      unitName: record.unitName,
      activityDate: record.activityDate,
      quantity: record.quantity.toFixed(2),
      totalScore: record.totalScore.toFixed(2),
      status: record.status,
    })),
  };
}

export async function getPeriodReport(
  periodId: string,
  context: WorkContext,
  filter: { departmentId?: string } = {},
) {
  requireWorkloadAccess(context);
  const period = await findPeriod(periodId);
  const records = await prisma.workloadRecord.findMany({
    where: visibleIn(context, {
      periodId,
      status: { in: ["VERIFIED", "SUBMITTED"] },
      ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
    }),
    include: { personnel: { select: { displayName: true, employeeCode: true } } },
    orderBy: [{ activityDate: "asc" }, { id: "asc" }],
  });

  const byPerson = new Map<string, typeof records>();
  for (const record of records) {
    const rows = byPerson.get(record.personnelId);
    if (rows) rows.push(record);
    else byPerson.set(record.personnelId, [record]);
  }

  return {
    period,
    totals: workloadTotals(records),
    categories: summarizeRecords(records).categories,
    people: [...byPerson]
      .map(([personnelId, rows]) => ({
        personnelId,
        displayName: rows[0]!.personnel.displayName,
        employeeCode: rows[0]!.personnel.employeeCode,
        ...workloadTotals(rows),
      }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, "th")),
  };
}

/** People the viewer can open a report for: those with records, plus themselves. */
export async function listReportPersonnel(periodId: string, context: WorkContext) {
  requireWorkloadAccess(context);

  return prisma.personnel.findMany({
    where: {
      OR: [
        {
          workloadRecords: {
            some: visibleIn(context, { periodId, status: { not: "CANCELLED" } }),
          },
        },
        ...(context.selfPersonnelId ? [{ id: context.selfPersonnelId }] : []),
      ],
    },
    orderBy: [{ displayName: "asc" }, { employeeCode: "asc" }],
    select: { id: true, displayName: true, employeeCode: true },
  });
}
