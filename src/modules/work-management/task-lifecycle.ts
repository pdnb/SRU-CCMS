import type { TaskStatus } from "@/generated/prisma/enums";

/**
 * Authoritative task state machine (ADR-0006). Pure and shared by services,
 * pages and tests.
 */
const TRANSITIONS: Readonly<Record<TaskStatus, readonly TaskStatus[]>> = {
  DRAFT: ["PENDING", "ASSIGNED", "CANCELLED"],
  PENDING: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["PENDING", "IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["WAITING", "SUBMITTED", "CANCELLED"],
  WAITING: ["IN_PROGRESS", "CANCELLED"],
  SUBMITTED: ["REVIEWING", "CANCELLED"],
  REVIEWING: ["REVISION_REQUIRED", "COMPLETED", "CANCELLED"],
  REVISION_REQUIRED: ["IN_PROGRESS", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const TASK_STATUSES = Object.keys(TRANSITIONS) as TaskStatus[];

export const CLOSED_TASK_STATUSES: readonly TaskStatus[] = ["COMPLETED", "CANCELLED"];

export const REVIEW_TASK_STATUSES: readonly TaskStatus[] = ["SUBMITTED", "REVIEWING"];

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isOpenStatus(status: TaskStatus): boolean {
  return !CLOSED_TASK_STATUSES.includes(status);
}

/** What may be changed on a task, apart from the status itself. */
export function taskCapabilities(status: TaskStatus) {
  const open = isOpenStatus(status);
  // Content under review must stay exactly as submitted.
  const unfrozen = open && !REVIEW_TASK_STATUSES.includes(status);

  return {
    editable: unfrozen,
    assignable: unfrozen,
    evidenceMutable: unfrozen,
    cancellable: open,
  };
}

/** `today` is the Bangkok calendar date encoded as UTC midnight. */
export function isOverdue(
  task: { status: TaskStatus; dueDate: Date | null },
  today: Date,
): boolean {
  return (
    task.dueDate !== null && isOpenStatus(task.status) && task.dueDate.getTime() < today.getTime()
  );
}
