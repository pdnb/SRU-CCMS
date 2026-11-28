import { describe, expect, it } from "vitest";
import { rollupProgress } from "@/modules/work-management/planning-rules";
import { taskCreateSchema, workflowSchema } from "@/modules/work-management/schemas";

describe("rollupProgress", () => {
  it("averages counted tasks and ignores drafts and cancelled ones", () => {
    expect(
      rollupProgress([
        { status: "COMPLETED", progress: 100 },
        { status: "IN_PROGRESS", progress: 25 },
        { status: "CANCELLED", progress: 90 },
        { status: "DRAFT", progress: 0 },
      ]),
    ).toEqual({ total: 2, completed: 1, progress: 63 });
  });

  it("is zero without tasks", () => {
    expect(rollupProgress([])).toEqual({ total: 0, completed: 0, progress: 0 });
  });
});

describe("work form schemas", () => {
  const task = {
    title: "งานทดสอบ",
    departmentId: "0192f0c4-1111-7111-8111-111111111111",
    priority: "NORMAL",
    minEvidenceCount: "1",
  };

  it("treats blank optional fields as absent and parses date-only values", () => {
    const parsed = taskCreateSchema.parse({ ...task, teamId: "", dueDate: "2027-01-31" });

    expect(parsed.teamId).toBeUndefined();
    expect(parsed.dueDate?.toISOString()).toBe("2027-01-31T00:00:00.000Z");
    expect(parsed.minEvidenceCount).toBe(1);
  });

  it("rejects impossible calendar dates", () => {
    expect(taskCreateSchema.safeParse({ ...task, dueDate: "2027-02-30" }).success).toBe(false);
  });

  it("rejects a short title and too much required evidence", () => {
    expect(taskCreateSchema.safeParse({ ...task, title: "ก" }).success).toBe(false);
    expect(taskCreateSchema.safeParse({ ...task, minEvidenceCount: "21" }).success).toBe(false);
  });

  it("requires a role for a ROLE approval step", () => {
    const result = workflowSchema.safeParse({
      code: "wf_1",
      name: "ทดสอบ",
      isActive: true,
      isDefault: false,
      steps: [{ name: "ผู้บริหาร", approverType: "ROLE", roleId: "" }],
    });

    expect(result.success).toBe(false);
  });
});
