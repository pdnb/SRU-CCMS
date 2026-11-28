import { describe, expect, it } from "vitest";
import {
  approvalBlockReason,
  canManageTask,
  canViewTask,
  scopeFor,
  type TaskAccessShape,
  type WorkContext,
} from "@/modules/work-management/access";

const context = (overrides: Partial<WorkContext> = {}): WorkContext => ({
  userId: "user-1",
  personnelId: "person-1",
  selfPersonnelId: "person-1",
  grants: [],
  departmentIds: ["dept-a"],
  teamIds: ["team-a"],
  ledTeamIds: [],
  ...overrides,
});

const grant = (
  roleCode: string,
  scope: "ALL" | "DEPARTMENT" | "TEAM" | "SELF",
  ...permissions: string[]
) => ({ roleCode, scope, permissions });

const task = (overrides: Partial<TaskAccessShape> = {}): TaskAccessShape => ({
  departmentId: "dept-b",
  teamId: "team-b",
  createdById: "someone",
  assigneePersonnelIds: [],
  ...overrides,
});

describe("scopeFor", () => {
  it("takes the scope only from roles that grant the permission", () => {
    const ctx = context({
      grants: [
        grant("STAFF", "ALL", "work.tasks.read"),
        grant("TEAM_LEADER", "TEAM", "work.tasks.read", "work.tasks.review"),
      ],
    });

    // A broad STAFF assignment must not widen the leader's review authority.
    expect(scopeFor(ctx, "work.tasks.review")).toBe("TEAM");
    expect(scopeFor(ctx, "work.tasks.read")).toBe("ALL");
    expect(scopeFor(ctx, "work.tasks.assign")).toBeNull();
  });
});

describe("canViewTask", () => {
  it("hides unrelated tasks from a SELF reader", () => {
    const ctx = context({ grants: [grant("STAFF", "SELF", "work.tasks.read")] });
    expect(canViewTask(ctx, task())).toBe(false);
  });

  it("always shows a task the user created or is assigned to", () => {
    const ctx = context({ grants: [grant("STAFF", "SELF", "work.tasks.read")] });
    expect(canViewTask(ctx, task({ createdById: "user-1" }))).toBe(true);
    expect(canViewTask(ctx, task({ assigneePersonnelIds: ["person-1"] }))).toBe(true);
  });

  it("shows nothing without the read permission, even to an assignee", () => {
    expect(canViewTask(context(), task({ assigneePersonnelIds: ["person-1"] }))).toBe(false);
  });

  it.each([
    ["ALL", task(), true],
    ["DEPARTMENT", task({ departmentId: "dept-a" }), true],
    ["DEPARTMENT", task(), false],
    ["TEAM", task({ teamId: "team-a" }), true],
    ["TEAM", task({ departmentId: "dept-a", teamId: null }), false],
  ] as const)("applies a %s read scope", (scope, shape, visible) => {
    const ctx = context({ grants: [grant("R", scope, "work.tasks.read")] });
    expect(canViewTask(ctx, shape)).toBe(visible);
  });
});

describe("canManageTask", () => {
  const manage = (scope: "ALL" | "DEPARTMENT" | "TEAM" | "SELF", ledTeamIds: string[] = []) =>
    context({ ledTeamIds, grants: [grant("R", scope, "work.tasks.update")] });

  it("lets a TEAM scope manage only teams it leads, not teams it merely joined", () => {
    const joined = task({ teamId: "team-a" });
    expect(canManageTask(manage("TEAM"), "work.tasks.update", joined)).toBe(false);
    expect(canManageTask(manage("TEAM", ["team-a"]), "work.tasks.update", joined)).toBe(true);
  });

  it("limits DEPARTMENT scope to its subtree and gives SELF nothing", () => {
    expect(canManageTask(manage("DEPARTMENT"), "work.tasks.update", task())).toBe(false);
    expect(
      canManageTask(manage("DEPARTMENT"), "work.tasks.update", task({ departmentId: "dept-a" })),
    ).toBe(true);
    expect(
      canManageTask(manage("SELF"), "work.tasks.update", task({ createdById: "user-1" })),
    ).toBe(false);
  });
});

describe("approvalBlockReason", () => {
  const reviewer = (scope: "ALL" | "DEPARTMENT" = "ALL", code = "DEPARTMENT_HEAD") =>
    context({ grants: [grant(code, scope, "work.tasks.review")] });
  const request = {
    step: { approverType: "SUPERVISOR" as const, roleCode: null },
    task: task(),
    submittedById: "someone",
    previousDeciderIds: [] as string[],
  };

  it("allows a covering supervisor", () => {
    expect(approvalBlockReason(reviewer(), request)).toBeNull();
  });

  it("refuses a reviewer whose scope does not cover the task", () => {
    expect(approvalBlockReason(reviewer("DEPARTMENT"), request)).toBe("NOT_ELIGIBLE");
  });

  it("refuses a user without the review permission", () => {
    expect(approvalBlockReason(context(), request)).toBe("NOT_ELIGIBLE");
  });

  it("refuses approving one's own work, as assignee or submitter", () => {
    expect(
      approvalBlockReason(reviewer(), {
        ...request,
        task: task({ assigneePersonnelIds: ["person-1"] }),
      }),
    ).toBe("OWN_WORK");
    expect(approvalBlockReason(reviewer(), { ...request, submittedById: "user-1" })).toBe(
      "OWN_WORK",
    );
  });

  it("refuses a second decision by the same person in one round", () => {
    expect(approvalBlockReason(reviewer(), { ...request, previousDeciderIds: ["user-1"] })).toBe(
      "ALREADY_DECIDED",
    );
  });

  it("requires the named role itself to cover the task for a ROLE step", () => {
    const roleStep = {
      ...request,
      step: { approverType: "ROLE" as const, roleCode: "DEPUTY_DIRECTOR" },
    };
    expect(approvalBlockReason(reviewer("ALL"), roleStep)).toBe("NOT_ELIGIBLE");
    expect(approvalBlockReason(reviewer("ALL", "DEPUTY_DIRECTOR"), roleStep)).toBeNull();

    // Holding the role narrowly while another role is broad must not count.
    const mixed = context({
      grants: [
        grant("DEPUTY_DIRECTOR", "DEPARTMENT", "work.tasks.review"),
        grant("DEPARTMENT_HEAD", "ALL", "work.tasks.review"),
      ],
    });
    expect(approvalBlockReason(mixed, roleStep)).toBe("NOT_ELIGIBLE");
  });
});
