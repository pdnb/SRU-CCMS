/** SLA arithmetic on 24×7 calendar minutes (ADR-0007 §3). Pure. */
import type { TicketPriority } from "@/generated/prisma/enums";

const MINUTE = 60_000;

export interface PolicyKey {
  priority: TicketPriority;
  categoryId: string | null;
  isActive: boolean;
}

/** A category's own policy wins over the default of the same priority. */
export function selectPolicy<T extends PolicyKey>(
  policies: readonly T[],
  priority: TicketPriority,
  categoryId: string,
): T | undefined {
  const usable = policies.filter((policy) => policy.isActive && policy.priority === priority);

  return (
    usable.find((policy) => policy.categoryId === categoryId) ??
    usable.find((policy) => policy.categoryId === null)
  );
}

export function dueDates(
  createdAt: Date,
  policy: { responseMinutes: number; resolutionMinutes: number } | undefined,
) {
  const after = (minutes: number) => new Date(createdAt.getTime() + minutes * MINUTE);

  return {
    responseDueAt: policy ? after(policy.responseMinutes) : null,
    resolutionDueAt: policy ? after(policy.resolutionMinutes) : null,
  };
}

/** The clock only stops for a ticket that was still on time when it began waiting. */
export function resumedResolutionDue(due: Date | null, waitingSince: Date, now: Date): Date | null {
  if (!due || waitingSince > due) return due;
  return new Date(due.getTime() + (now.getTime() - waitingSince.getTime()));
}

/**
 * Deadline after a priority or category change. A missed deadline, or one a
 * finished milestone was judged against, is a fact and is never rewritten.
 */
export function rescheduleDue(
  current: Date | null,
  next: Date | null,
  now: Date,
  doneAt: Date | null,
): Date | null {
  if (current && (doneAt !== null || now > current)) return current;
  return next;
}

export type SlaState = "NONE" | "MET" | "PENDING" | "PAUSED" | "BREACHED";

export function slaState(input: {
  due: Date | null;
  doneAt: Date | null;
  pausedAt?: Date | null;
  now: Date;
}): SlaState {
  const { due, doneAt, pausedAt, now } = input;
  if (!due) return "NONE";
  if (doneAt) return doneAt <= due ? "MET" : "BREACHED";
  if (pausedAt) return pausedAt <= due ? "PAUSED" : "BREACHED";
  return now <= due ? "PENDING" : "BREACHED";
}
