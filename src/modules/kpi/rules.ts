/**
 * The single place where KPI figures are calculated and judged (ADR-0009 §5).
 * Pure; every screen and export goes through these functions.
 */
import { Prisma } from "@/generated/prisma/client";
import type { KpiDataSource, KpiDirection, KpiReportStatus } from "@/generated/prisma/enums";

export type MeasureKind = "RATE" | "AVERAGE" | "COUNT";

const decimal = (value: string | number) => new Prisma.Decimal(value);

const round = (value: Prisma.Decimal) => value.toFixed(2, Prisma.Decimal.ROUND_HALF_UP);

/** `null` means there is nothing to measure, which is not the same as zero. */
export function measure(kind: MeasureKind, numerator: number, denominator: number): string | null {
  if (kind === "COUNT") return round(decimal(numerator));
  if (denominator === 0) return null;

  const scaled = decimal(numerator).times(kind === "RATE" ? 100 : 1);
  return round(scaled.dividedBy(denominator));
}

export type KpiStatus = "ACHIEVED" | "NEAR" | "MISSED" | "NO_DATA";

export interface TargetShape {
  direction: KpiDirection;
  targetValue: string;
  warningValue: string | null;
}

function reaches(direction: KpiDirection, actual: Prisma.Decimal, bound: string): boolean {
  return direction === "HIGHER_IS_BETTER" ? actual.gte(bound) : actual.lte(bound);
}

export function assessKpi(
  target: TargetShape,
  actual: string | null,
): { status: KpiStatus; achievementPercent: string | null } {
  if (actual === null) return { status: "NO_DATA", achievementPercent: null };

  const value = decimal(actual);
  const status: KpiStatus = reaches(target.direction, value, target.targetValue)
    ? "ACHIEVED"
    : target.warningValue !== null && reaches(target.direction, value, target.warningValue)
      ? "NEAR"
      : "MISSED";

  const goal = decimal(target.targetValue);
  const [above, below] = target.direction === "HIGHER_IS_BETTER" ? [value, goal] : [goal, value];

  return {
    status,
    achievementPercent:
      goal.isZero() || below.isZero() ? null : round(above.times(100).dividedBy(below)),
  };
}

/** The warning bound must lie on the worse side of the target. */
export function isWarningValid(
  direction: KpiDirection,
  targetValue: string,
  warningValue: string | null,
): boolean {
  if (warningValue === null) return true;
  const warning = decimal(warningValue);
  return direction === "HIGHER_IS_BETTER" ? warning.lt(targetValue) : warning.gt(targetValue);
}

export interface KpiFigure {
  value: string | null;
  numerator: number | null;
  denominator: number | null;
}

export type ValueBasis = "CONFIRMED" | "LIVE" | "DRAFT" | "NONE";

const NOTHING: KpiFigure = { value: null, numerator: null, denominator: null };

/**
 * Which figure a target currently has. A confirmed value is frozen; otherwise an
 * automatic source is always computed live and a manual one shows its draft.
 */
export function resolveKpiValue(
  dataSource: KpiDataSource,
  stored:
    (Omit<KpiFigure, "value"> & { status: KpiReportStatus; actualValue: string | null }) | null,
  live: KpiFigure | null,
): KpiFigure & { basis: ValueBasis } {
  const fromStored = (basis: ValueBasis) => ({
    value: stored!.actualValue,
    numerator: stored!.numerator,
    denominator: stored!.denominator,
    basis,
  });

  if (stored?.status === "CONFIRMED") return fromStored("CONFIRMED");
  if (dataSource === "MANUAL") return stored ? fromStored("DRAFT") : { ...NOTHING, basis: "NONE" };

  const figure = live ?? NOTHING;
  return { ...figure, basis: figure.value === null ? "NONE" : "LIVE" };
}

export function summarizeStatuses(statuses: readonly KpiStatus[]) {
  const summary = { total: statuses.length, ACHIEVED: 0, NEAR: 0, MISSED: 0, NO_DATA: 0 };
  for (const status of statuses) summary[status] += 1;
  return summary;
}
