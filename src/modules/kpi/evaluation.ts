/**
 * Turns a stored target into its current figure. The KPI pages, the dashboard,
 * the report and the exports all go through here (ADR-0009 §5).
 */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { KpiDataSource } from "@/generated/prisma/enums";
import { departmentSubtree } from "@/modules/organization/subtree";
import { computeKpi } from "@/modules/kpi/data-sources";
import { assessKpi, resolveKpiValue, type KpiFigure } from "@/modules/kpi/rules";
import { fiscalWindow } from "@/modules/reporting/period";

export const targetInclude = {
  definition: { include: { category: true } },
  period: true,
  department: { select: { id: true, name: true } },
  report: true,
} satisfies Prisma.KpiTargetInclude;

export type TargetWithRelations = Prisma.KpiTargetGetPayload<{ include: typeof targetInclude }>;

export async function liveFigure(
  target: {
    departmentId: string | null;
    period: { startDate: Date; endDate: Date };
    definition: { dataSource: KpiDataSource };
  },
  today: Date,
): Promise<KpiFigure> {
  return computeKpi(target.definition.dataSource, {
    window: fiscalWindow(target.period),
    departmentIds: target.departmentId ? await departmentSubtree(target.departmentId) : null,
    today,
  });
}

export async function evaluateTarget(target: TargetWithRelations, today: Date) {
  const { definition, period, report } = target;
  const needsLive = report?.status !== "CONFIRMED" && definition.dataSource !== "MANUAL";
  const figure = resolveKpiValue(
    definition.dataSource,
    report ? { ...report, actualValue: report.actualValue.toFixed(2) } : null,
    needsLive ? await liveFigure(target, today) : null,
  );
  const targetValue = target.targetValue.toFixed(2);
  const warningValue = target.warningValue?.toFixed(2) ?? null;

  return {
    targetId: target.id,
    definitionCode: definition.code,
    definitionName: definition.name,
    categoryName: definition.category.name,
    categoryOrder: definition.category.sortOrder,
    unitName: definition.unitName,
    direction: definition.direction,
    dataSource: definition.dataSource,
    periodId: period.id,
    periodName: period.name,
    periodStatus: period.status,
    periodStart: period.startDate,
    periodEnd: period.endDate,
    departmentId: target.departmentId,
    departmentName: target.department?.name ?? null,
    targetValue,
    warningValue,
    ...figure,
    ...assessKpi({ direction: definition.direction, targetValue, warningValue }, figure.value),
  };
}

export type KpiResultRow = Awaited<ReturnType<typeof evaluateTarget>>;
