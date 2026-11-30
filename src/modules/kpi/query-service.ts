import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import { canActOnTarget, visibleTargetWhere } from "@/modules/kpi/access";
import { evaluateTarget, targetInclude, type KpiResultRow } from "@/modules/kpi/evaluation";
import { targetNotFound } from "@/modules/kpi/target-service";
import { departmentSubtree } from "@/modules/organization/subtree";
import type { WorkContext } from "@/modules/work-management/access";
import { requireCan } from "@/modules/work-management/errors";
import { userName } from "@/modules/work-management/task-query-service";

const READ = "kpi.reports.read";

export interface KpiResultFilter {
  fiscalYearId: string;
  periodId?: string;
  /** Targets of this unit and its sub-units. */
  departmentId?: string;
  includeDraft?: boolean;
}

const order = (a: KpiResultRow, b: KpiResultRow) =>
  a.categoryOrder - b.categoryOrder ||
  a.categoryName.localeCompare(b.categoryName, "th") ||
  a.definitionCode.localeCompare(b.definitionCode) ||
  a.periodStart.getTime() - b.periodStart.getTime() ||
  // The organisation figure comes before the units.
  (a.departmentName ?? "").localeCompare(b.departmentName ?? "", "th") ||
  a.targetId.localeCompare(b.targetId);

export async function listKpiResults(
  filter: KpiResultFilter,
  context: WorkContext,
  today: Date = todayInBangkok(),
): Promise<KpiResultRow[]> {
  requireCan(context, READ);
  const period: Prisma.KpiPeriodWhereInput = {
    fiscalYearId: filter.fiscalYearId,
    ...(filter.periodId ? { id: filter.periodId } : {}),
    ...(filter.includeDraft ? {} : { status: { not: "DRAFT" } }),
  };
  const targets = await prisma.kpiTarget.findMany({
    where: {
      AND: [
        visibleTargetWhere(context),
        { period },
        filter.departmentId
          ? { departmentId: { in: await departmentSubtree(filter.departmentId) } }
          : {},
      ],
    },
    include: targetInclude,
  });

  const rows: KpiResultRow[] = [];
  // One at a time keeps the connection pool free for other requests.
  for (const target of targets) rows.push(await evaluateTarget(target, today));
  return rows.sort(order);
}

export async function getKpiTarget(
  targetId: string,
  context: WorkContext,
  today: Date = todayInBangkok(),
) {
  requireCan(context, READ);
  const target = await prisma.kpiTarget.findFirst({
    where: { AND: [{ id: targetId }, visibleTargetWhere(context)] },
    include: {
      ...targetInclude,
      period: { include: { fiscalYear: { select: { year: true, isClosed: true } } } },
      report: { include: { recordedBy: userName, confirmedBy: userName } },
    },
  });
  if (!target) throw targetNotFound();

  const [row, activity] = await Promise.all([
    evaluateTarget(target, today),
    prisma.auditLog.findMany({
      where: { entityType: "kpi_target", entityId: targetId },
      include: { actor: userName },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    }),
  ]);
  const { report, period } = target;
  const confirmed = report?.status === "CONFIRMED";
  const yearOpen = !period.fiscalYear.isClosed;
  const started = today >= period.startDate;
  const may = (permission: Parameters<typeof canActOnTarget>[1]) =>
    yearOpen && canActOnTarget(context, permission, target.departmentId);

  return {
    ...row,
    fiscalYear: period.fiscalYear.year,
    description: target.definition.description,
    targetNote: target.note,
    resultNote: report?.note ?? null,
    recordedByName: report ? displayNameOf(report.recordedBy) : null,
    confirmedByName: report?.confirmedBy ? displayNameOf(report.confirmedBy) : null,
    confirmedAt: report?.confirmedAt ?? null,
    canEdit: !confirmed && period.status !== "CLOSED" && may("kpi.targets.manage"),
    canRecord:
      !confirmed &&
      started &&
      period.status !== "DRAFT" &&
      row.dataSource === "MANUAL" &&
      may("kpi.results.record"),
    canConfirm:
      !confirmed &&
      started &&
      period.status !== "DRAFT" &&
      row.value !== null &&
      may("kpi.results.confirm"),
    canReopen: confirmed && may("kpi.results.confirm"),
    activity: activity.map((entry) => ({
      id: entry.id,
      action: entry.action,
      actorName: entry.actor ? displayNameOf(entry.actor) : "ระบบ",
      at: entry.createdAt,
    })),
  };
}
