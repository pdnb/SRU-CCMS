/**
 * Automatic KPI sources (ADR-0009 §5). They read every record of the unit the
 * target is about, never the viewer's subset, so all viewers get one value.
 * "Overdue" is judged by Asia/Bangkok calendar days, as of `today`.
 */
import "server-only";
import type { KpiDataSource } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { scheduleDepartmentWhere } from "@/modules/calendar/access";
import { collectOccurrences } from "@/modules/calendar/occurrence-query";
import { measure, type KpiFigure, type MeasureKind } from "@/modules/kpi/rules";
import { bangkokDay, type DateWindow } from "@/modules/reporting/period";

export interface KpiScope {
  window: DateWindow;
  /** `null` measures the whole organisation. */
  departmentIds: string[] | null;
  today: Date;
}

interface Counts {
  kind: MeasureKind;
  numerator: number;
  denominator: number;
}

const unit = (scope: KpiScope) =>
  scope.departmentIds ? { departmentId: { in: scope.departmentIds } } : {};

const rate = (total: number, met: number): Counts => ({
  kind: "RATE",
  numerator: met,
  denominator: total,
});

const count = (value: number): Counts => ({ kind: "COUNT", numerator: value, denominator: 0 });

async function taskOnTimeRate(scope: KpiScope): Promise<Counts> {
  const rows = await prisma.task.findMany({
    where: {
      ...unit(scope),
      dueDate: scope.window.dates,
      status: { notIn: ["DRAFT", "CANCELLED"] },
    },
    select: { dueDate: true, completedAt: true },
  });
  const judged = rows.filter((row) => row.completedAt || row.dueDate! < scope.today);
  const onTime = judged.filter(
    (row) => row.completedAt && bangkokDay(row.completedAt) <= row.dueDate!,
  );
  return rate(judged.length, onTime.length);
}

async function tasksCompleted(scope: KpiScope): Promise<Counts> {
  return count(
    await prisma.task.count({
      where: { ...unit(scope), status: "COMPLETED", completedAt: scope.window.instants },
    }),
  );
}

async function ticketSlaRate(scope: KpiScope): Promise<Counts> {
  const rows = await prisma.ticket.findMany({
    where: {
      ...unit(scope),
      resolutionDueAt: scope.window.instants,
      status: { not: "CANCELLED" },
    },
    select: { resolutionDueAt: true, resolvedAt: true, waitingSince: true },
  });
  const judged = rows.filter((row) => {
    if (row.resolvedAt) return true;
    // A clock paused before the deadline has not been missed (ADR-0007 §3).
    if (row.waitingSince && row.waitingSince <= row.resolutionDueAt!) return false;
    return bangkokDay(row.resolutionDueAt!) < scope.today;
  });
  const met = judged.filter((row) => row.resolvedAt && row.resolvedAt <= row.resolutionDueAt!);
  return rate(judged.length, met.length);
}

async function ticketsResolved(scope: KpiScope): Promise<Counts> {
  return count(
    await prisma.ticket.count({
      where: { ...unit(scope), resolvedAt: scope.window.instants, status: { not: "CANCELLED" } },
    }),
  );
}

async function ticketSatisfaction(scope: KpiScope): Promise<Counts> {
  const ratings = await prisma.ticket.aggregate({
    where: { ...unit(scope), closedAt: scope.window.instants, satisfactionRating: { not: null } },
    _sum: { satisfactionRating: true },
    _count: { satisfactionRating: true },
  });
  return {
    kind: "AVERAGE",
    numerator: ratings._sum.satisfactionRating ?? 0,
    denominator: ratings._count.satisfactionRating,
  };
}

async function maintenanceCompletionRate(scope: KpiScope): Promise<Counts> {
  const rows = await collectOccurrences(
    scope.departmentIds ? scheduleDepartmentWhere(scope.departmentIds) : {},
    { from: scope.window.dates.gte, to: scope.window.dates.lte },
    scope.today,
  );
  const judged = rows.filter((row) => row.state !== "DUE" && row.state !== "UPCOMING");
  return rate(judged.length, judged.filter((row) => row.state === "COMPLETED_ON_TIME").length);
}

const SOURCES: Record<Exclude<KpiDataSource, "MANUAL">, (scope: KpiScope) => Promise<Counts>> = {
  TASK_ON_TIME_RATE: taskOnTimeRate,
  TASKS_COMPLETED: tasksCompleted,
  TICKET_SLA_RATE: ticketSlaRate,
  TICKETS_RESOLVED: ticketsResolved,
  TICKET_SATISFACTION: ticketSatisfaction,
  PM_COMPLETION_RATE: maintenanceCompletionRate,
};

const NOTHING: KpiFigure = { value: null, numerator: null, denominator: null };

export async function computeKpi(source: KpiDataSource, scope: KpiScope): Promise<KpiFigure> {
  // A period that has not started has no figure; "0 completed" would be a claim.
  if (source === "MANUAL" || scope.today < scope.window.dates.gte) return NOTHING;

  const { kind, numerator, denominator } = await SOURCES[source](scope);
  return {
    value: measure(kind, numerator, denominator),
    numerator,
    denominator: kind === "COUNT" ? null : denominator,
  };
}
