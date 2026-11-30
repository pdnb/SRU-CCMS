/**
 * Preventive maintenance due dates (ADR-0009 §3). Pure. Dates are calendar days
 * encoded as UTC midnight, like PostgreSQL `DATE` values.
 */
import type { MaintenanceInterval } from "@/generated/prisma/enums";

export interface RecurrenceRule {
  firstDueDate: Date;
  intervalValue: number;
  intervalUnit: MaintenanceInterval;
  /** Last day on which an occurrence may fall. */
  endDate: Date | null;
}

/** How far ahead an occurrence counts as due and may be recorded. */
export const PM_LEAD_DAYS = 30;

const DAY_MS = 86_400_000;

export const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * DAY_MS);

/** Always measured from the first date, so a short month never shifts later ones. */
function occurrenceAt(rule: RecurrenceRule, index: number): Date {
  const { firstDueDate: first, intervalValue, intervalUnit } = rule;
  const steps = index * intervalValue;
  if (intervalUnit === "DAY") return addDays(first, steps);
  if (intervalUnit === "WEEK") return addDays(first, steps * 7);

  const months = first.getUTCMonth() + steps * (intervalUnit === "YEAR" ? 12 : 1);
  const year = first.getUTCFullYear();
  const lastDay = new Date(Date.UTC(year, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, months, Math.min(first.getUTCDate(), lastDay)));
}

export function occurrencesBetween(rule: RecurrenceRule, from: Date, to: Date): Date[] {
  if (!Number.isInteger(rule.intervalValue) || rule.intervalValue < 1) {
    throw new RangeError("maintenance interval must be a positive whole number");
  }
  const last = rule.endDate && rule.endDate < to ? rule.endDate : to;
  const dates: Date[] = [];

  for (let index = 0; ; index += 1) {
    const date = occurrenceAt(rule, index);
    if (date > last) return dates;
    if (date >= from) dates.push(date);
  }
}

export function isOccurrence(rule: RecurrenceRule, date: Date): boolean {
  return occurrencesBetween(rule, date, date).length === 1;
}

export type OccurrenceState =
  "COMPLETED_ON_TIME" | "COMPLETED_LATE" | "SKIPPED" | "OVERDUE" | "DUE" | "UPCOMING";

export function occurrenceState(
  dueDate: Date,
  record: { status: "COMPLETED" | "SKIPPED"; completedOn: Date | null } | null,
  today: Date,
): OccurrenceState {
  if (record) {
    if (record.status === "SKIPPED") return "SKIPPED";
    return record.completedOn! <= dueDate ? "COMPLETED_ON_TIME" : "COMPLETED_LATE";
  }
  if (dueDate < today) return "OVERDUE";
  return dueDate <= addDays(today, PM_LEAD_DAYS) ? "DUE" : "UPCOMING";
}
