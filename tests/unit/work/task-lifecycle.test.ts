import { describe, expect, it } from "vitest";
import {
  TASK_STATUSES,
  canTransition,
  isOpenStatus,
  isOverdue,
  taskCapabilities,
} from "@/modules/work-management/task-lifecycle";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe("task status transitions", () => {
  // The complete table from ADR-0006; anything not listed must be refused.
  const allowed: Record<string, string[]> = {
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

  it("covers the ten statuses of the specification", () => {
    expect([...TASK_STATUSES].sort()).toEqual(Object.keys(allowed).sort());
  });

  it.each(TASK_STATUSES.flatMap((from) => TASK_STATUSES.map((to) => [from, to] as const)))(
    "%s → %s",
    (from, to) => {
      expect(canTransition(from, to)).toBe(allowed[from]!.includes(to));
    },
  );

  it("only reaches COMPLETED through review", () => {
    const sources = TASK_STATUSES.filter((from) => canTransition(from, "COMPLETED"));
    expect(sources).toEqual(["REVIEWING"]);
  });
});

describe("task capabilities by status", () => {
  it("freezes content, assignees and evidence while under review", () => {
    for (const status of ["SUBMITTED", "REVIEWING"] as const) {
      expect(taskCapabilities(status)).toMatchObject({
        editable: false,
        assignable: false,
        evidenceMutable: false,
        cancellable: true,
      });
    }
  });

  it("freezes everything on a finished task", () => {
    for (const status of ["COMPLETED", "CANCELLED"] as const) {
      expect(taskCapabilities(status)).toEqual({
        editable: false,
        assignable: false,
        evidenceMutable: false,
        cancellable: false,
      });
      expect(isOpenStatus(status)).toBe(false);
    }
  });
});

describe("isOverdue", () => {
  const today = day("2026-11-27");

  it("is true only after the due date has passed", () => {
    expect(isOverdue({ status: "IN_PROGRESS", dueDate: day("2026-11-26") }, today)).toBe(true);
    expect(isOverdue({ status: "IN_PROGRESS", dueDate: day("2026-11-27") }, today)).toBe(false);
  });

  it("is false without a due date or once the task is finished", () => {
    expect(isOverdue({ status: "IN_PROGRESS", dueDate: null }, today)).toBe(false);
    expect(isOverdue({ status: "COMPLETED", dueDate: day("2020-01-01") }, today)).toBe(false);
    expect(isOverdue({ status: "CANCELLED", dueDate: day("2020-01-01") }, today)).toBe(false);
  });
});
