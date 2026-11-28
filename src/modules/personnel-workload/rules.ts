/** Pure workload rules (ADR-0008). */
import { Prisma } from "@/generated/prisma/client";
import type { WorkloadPeriodStatus, WorkloadRecordStatus } from "@/generated/prisma/enums";

export const RECORD_TRANSITIONS: Readonly<
  Record<WorkloadRecordStatus, readonly WorkloadRecordStatus[]>
> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["VERIFIED", "RETURNED", "REJECTED"],
  RETURNED: ["SUBMITTED", "CANCELLED"],
  VERIFIED: [],
  REJECTED: [],
  CANCELLED: [],
};

export const PERIOD_TRANSITIONS: Readonly<
  Record<WorkloadPeriodStatus, readonly WorkloadPeriodStatus[]>
> = {
  DRAFT: ["OPEN"],
  OPEN: ["CLOSED"],
  CLOSED: ["OPEN"],
};

export function recordCapabilities(status: WorkloadRecordStatus) {
  return {
    /** The owner may change the record and its evidence. */
    editable: status === "DRAFT" || status === "RETURNED",
    reviewable: status === "SUBMITTED",
  };
}

export const MAX_EVIDENCE_PER_RECORD = 20;

type Amount = string | Prisma.Decimal;

export const computeScore = (quantity: Amount, scorePerUnit: Amount): string =>
  new Prisma.Decimal(quantity)
    .times(scorePerUnit)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    .toFixed(2);

export type ActivityDateProblem = "OUTSIDE_PERIOD" | "IN_FUTURE";

/** All arguments are date-only values at UTC midnight. */
export function activityDateProblem(
  date: Date,
  period: { startDate: Date; endDate: Date },
  today: Date,
): ActivityDateProblem | null {
  if (date < period.startDate || date > period.endDate) return "OUTSIDE_PERIOD";
  return date > today ? "IN_FUTURE" : null;
}

export interface SummaryRecord {
  status: WorkloadRecordStatus;
  categoryName: string;
  groupName: string;
  itemName: string;
  unitName: string;
  quantity: Amount;
  totalScore: Amount;
}

export interface WorkloadTotals {
  verifiedCount: number;
  verifiedScore: string;
  pendingCount: number;
  pendingScore: string;
}

const total = (records: readonly SummaryRecord[], key: "quantity" | "totalScore"): string =>
  records.reduce((sum, row) => sum.plus(row[key]), new Prisma.Decimal(0)).toFixed(2);

/** Verified work is the result; submitted work is reported apart as pending. */
export function workloadTotals(records: readonly SummaryRecord[]): WorkloadTotals {
  const verified = records.filter((row) => row.status === "VERIFIED");
  const pending = records.filter((row) => row.status === "SUBMITTED");

  return {
    verifiedCount: verified.length,
    verifiedScore: total(verified, "totalScore"),
    pendingCount: pending.length,
    pendingScore: total(pending, "totalScore"),
  };
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return [...groups.values()];
}

export function summarizeRecords(records: readonly SummaryRecord[]) {
  const verified = records.filter((row) => row.status === "VERIFIED");

  return {
    ...workloadTotals(records),
    items: groupBy(verified, (row) =>
      JSON.stringify([row.categoryName, row.groupName, row.itemName, row.unitName]),
    ).map((rows) => {
      const { categoryName, groupName, itemName, unitName } = rows[0]!;
      return {
        categoryName,
        groupName,
        itemName,
        unitName,
        count: rows.length,
        quantity: total(rows, "quantity"),
        score: total(rows, "totalScore"),
      };
    }),
    categories: groupBy(verified, (row) => row.categoryName).map((rows) => ({
      categoryName: rows[0]!.categoryName,
      score: total(rows, "totalScore"),
    })),
  };
}
