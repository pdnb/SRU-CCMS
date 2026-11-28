/** Acceptance: "Tasks can be created and assigned." (PostgreSQL) */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  addDependency,
  cancelTask,
  publishTask,
  removeDependency,
  setAssignees,
  updateTask,
} from "@/modules/work-management/task-service";
import { startTask } from "@/modules/work-management/task-execution-service";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, day, makeUser, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { as, decide, newTask, submittedTask, taskRow } from "../helpers/work-flows";

describe("task creation and assignment", () => {
  let world: WorkWorld;

  const activeAssignees = (taskId: string) =>
    prisma.taskAssignee.findMany({ where: { taskId, removedAt: null } });
  const historyOf = async (taskId: string) =>
    (
      await prisma.taskStatusHistory.findMany({
        where: { taskId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      })
    ).map((row) => `${row.fromStatus ?? "-"}>${row.toStatus}`);
  const fields = (overrides: Record<string, unknown> = {}) => ({
    title: "ชื่อใหม่",
    departmentId: world.departmentA,
    teamId: world.teamA,
    priority: "URGENT" as const,
    minEvidenceCount: 0,
    approvalWorkflowId: world.workflowId,
    ...overrides,
  });

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    world = await createWorkWorld();
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("creates an assigned task with a number, default workflow, history and audit", async () => {
    const taskId = await newTask(world, {
      assigneeIds: [world.staff.personnelId, world.colleague.personnelId],
    });

    const task = await taskRow(taskId);
    expect(task.taskNo).toMatch(/^TSK-\d{4}-000001$/);
    expect(task).toMatchObject({
      status: "ASSIGNED",
      approvalWorkflowId: world.workflowId,
      createdById: world.head.userId,
    });

    const assignees = await activeAssignees(taskId);
    expect(assignees).toHaveLength(2);
    expect(assignees.filter((row) => row.isPrimary).map((row) => row.personnelId)).toEqual([
      world.staff.personnelId,
    ]);
    expect(await historyOf(taskId)).toEqual(["->ASSIGNED"]);
    expect(
      await prisma.auditLog.count({ where: { entityId: taskId, action: "work.task.created" } }),
    ).toBe(1);
  });

  it("issues unique sequential numbers under concurrent creation", async () => {
    await Promise.all(Array.from({ length: 8 }, () => newTask(world)));

    const numbers = (await prisma.task.findMany()).map((task) => task.taskNo.slice(-6)).sort();
    expect(numbers).toEqual(Array.from({ length: 8 }, (_, i) => `00000${i + 1}`));
  });

  it("keeps drafts and unassigned tasks distinct, and publishes a draft", async () => {
    const pending = await newTask(world, { assigneeIds: [], primaryId: undefined });
    const draft = await newTask(world, { asDraft: true });
    expect((await taskRow(pending)).status).toBe("PENDING");
    expect((await taskRow(draft)).status).toBe("DRAFT");
    await expect(startTask(draft, ...(await as(world.staff.userId)))).rejects.toMatchObject({
      code: "INVALID_TASK_STATUS",
    });

    await publishTask(draft, ...(await as(world.head.userId)));

    expect((await taskRow(draft)).status).toBe("ASSIGNED");
  });

  it.each([
    ["no primary", { primaryId: undefined }],
    ["a primary who is not an assignee", { primaryId: "colleague" }],
  ])("rejects assignees with %s", async (_label, override) => {
    const primaryId =
      override.primaryId === "colleague" ? world.colleague.personnelId : override.primaryId;

    await expect(newTask(world, { primaryId })).rejects.toMatchObject({
      code: "PRIMARY_REQUIRED",
    });
    expect(await prisma.task.count()).toBe(0);
  });

  it("rejects an inactive assignee, an inactive department and a foreign team", async () => {
    await prisma.personnel.update({
      where: { id: world.staff.personnelId },
      data: { status: "INACTIVE" },
    });
    await expect(newTask(world)).rejects.toMatchObject({ code: "ASSIGNEE_NOT_ACTIVE" });

    await expect(
      newTask(
        world,
        { departmentId: world.departmentB, assigneeIds: [], primaryId: undefined },
        world.admin,
      ),
    ).rejects.toMatchObject({ code: "TEAM_DEPARTMENT_MISMATCH" });

    await prisma.department.update({
      where: { id: world.departmentA },
      data: { isActive: false },
    });
    await expect(newTask(world, { assigneeIds: [], primaryId: undefined })).rejects.toMatchObject({
      code: "DEPARTMENT_INACTIVE",
    });
  });

  it("rejects a due date before the start date", async () => {
    await expect(
      newTask(world, { startDate: day("2027-02-02"), dueDate: day("2027-02-01") }),
    ).rejects.toMatchObject({ code: "INVALID_DATE_RANGE" });
  });

  it("stops staff and out-of-scope managers from creating tasks", async () => {
    // No assignees, so only the creation scope can be what refuses these.
    const unassigned = { assigneeIds: [], primaryId: undefined };

    await expect(newTask(world, unassigned, world.staff.userId)).rejects.toMatchObject({
      httpStatus: 403,
    });
    await expect(
      newTask(
        world,
        { ...unassigned, departmentId: world.departmentB, teamId: undefined },
        world.head.userId,
      ),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
    // A team leader manages only tasks of the team they lead.
    await expect(
      newTask(world, { ...unassigned, teamId: undefined }, world.leader.userId),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
    expect(await prisma.task.count()).toBe(0);
    await expect(newTask(world, {}, world.leader.userId)).resolves.toEqual(expect.any(String));
  });

  it("does not let a broad unrelated role widen management scope", async () => {
    const mixed = await makeUser(
      [
        ["STAFF", "ALL"],
        ["TEAM_LEADER", "TEAM"],
      ],
      { departmentId: world.departmentB },
    );

    await expect(newTask(world, {}, mixed.userId)).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("limits whom each scope may assign", async () => {
    const taskId = await newTask(world, { assigneeIds: [], primaryId: undefined });
    const outsider = {
      assigneeIds: [world.outsider.personnelId],
      primaryId: world.outsider.personnelId,
    };

    for (const manager of [world.head.userId, world.leader.userId]) {
      await expect(setAssignees(taskId, outsider, ...(await as(manager)))).rejects.toMatchObject({
        code: "ASSIGNEE_OUT_OF_SCOPE",
      });
    }
    await setAssignees(taskId, outsider, ...(await as(world.admin)));

    expect((await taskRow(taskId)).status).toBe("ASSIGNED");
  });

  it("preserves assignment history when assignees and the primary change", async () => {
    const taskId = await newTask(world);

    await setAssignees(
      taskId,
      {
        assigneeIds: [world.staff.personnelId, world.colleague.personnelId],
        primaryId: world.colleague.personnelId,
      },
      ...(await as(world.head.userId)),
    );

    const rows = await prisma.taskAssignee.findMany({ where: { taskId } });
    expect(rows.filter((row) => row.removedAt !== null)).toHaveLength(1);
    expect((await activeAssignees(taskId)).find((row) => row.isPrimary)?.personnelId).toBe(
      world.colleague.personnelId,
    );

    await setAssignees(taskId, { assigneeIds: [] }, ...(await as(world.head.userId)));
    expect((await taskRow(taskId)).status).toBe("PENDING");
    expect(await prisma.taskAssignee.count({ where: { taskId } })).toBe(3);
    expect(await historyOf(taskId)).toEqual(["->ASSIGNED", "ASSIGNED>PENDING"]);
  });

  it("never leaves work in progress without a responsible person", async () => {
    const taskId = await newTask(world);
    await startTask(taskId, ...(await as(world.staff.userId)));

    await expect(
      setAssignees(taskId, { assigneeIds: [] }, ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "PRIMARY_REQUIRED" });
  });

  it("records edits with before and after values", async () => {
    const taskId = await newTask(world);

    await updateTask(taskId, fields(), ...(await as(world.head.userId)));

    expect(await taskRow(taskId)).toMatchObject({ title: "ชื่อใหม่", priority: "URGENT" });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: taskId, action: "work.task.updated" },
    });
    expect(audit.changes).toMatchObject({
      title: { before: "ปรับปรุงระบบเครือข่าย", after: "ชื่อใหม่" },
    });
  });

  it("will not let a manager move a task outside their own scope", async () => {
    const taskId = await newTask(world);

    await expect(
      updateTask(
        taskId,
        fields({ departmentId: world.departmentB, teamId: undefined }),
        ...(await as(world.head.userId)),
      ),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
  });

  it("freezes content and assignees while under review and after completion", async () => {
    const taskId = await submittedTask(world);
    const blocked = async () => {
      await expect(
        updateTask(taskId, fields(), ...(await as(world.head.userId))),
      ).rejects.toMatchObject({ code: "TASK_LOCKED" });
      await expect(
        setAssignees(taskId, { assigneeIds: [] }, ...(await as(world.head.userId))),
      ).rejects.toMatchObject({ code: "TASK_LOCKED" });
    };

    await blocked();
    await decide(taskId, world.head.userId);
    await blocked();
    await expect(
      cancelTask(taskId, "ยกเลิก", ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "INVALID_TASK_STATUS" });
  });

  it("cancels with a reason, closing pending approvals and keeping the task", async () => {
    const taskId = await submittedTask(world);

    await cancelTask(taskId, "ซ้ำกับงานอื่น", ...(await as(world.head.userId)));

    expect(await taskRow(taskId)).toMatchObject({ status: "CANCELLED" });
    expect(await prisma.taskApproval.findMany({ where: { taskId } })).toMatchObject([
      { status: "CANCELLED", decidedById: null },
    ]);
    const last = await prisma.taskStatusHistory.findFirstOrThrow({
      where: { taskId, toStatus: "CANCELLED" },
    });
    expect(last.note).toBe("ซ้ำกับงานอื่น");
  });

  it("blocks starting until predecessors complete and refuses dependency cycles", async () => {
    const first = await newTask(world);
    const second = await newTask(world);
    const third = await newTask(world);
    const manager = await as(world.head.userId);

    await addDependency(second, first, ...manager);
    await addDependency(third, second, ...manager);
    await expect(addDependency(first, third, ...manager)).rejects.toMatchObject({
      code: "DEPENDENCY_CYCLE",
    });
    await expect(startTask(second, ...(await as(world.staff.userId)))).rejects.toMatchObject({
      code: "DEPENDENCY_INCOMPLETE",
    });

    await removeDependency(second, first, ...manager);
    await startTask(second, ...(await as(world.staff.userId)));
    expect((await taskRow(second)).status).toBe("IN_PROGRESS");
  });

  it("does not let a cancelled predecessor block work", async () => {
    const first = await newTask(world);
    const second = await newTask(world);
    await addDependency(second, first, ...(await as(world.head.userId)));
    await cancelTask(first, "ไม่ต้องทำแล้ว", ...(await as(world.head.userId)));

    await startTask(second, ...(await as(world.staff.userId)));

    expect((await taskRow(second)).status).toBe("IN_PROGRESS");
  });

  it("refuses to link a task the manager cannot see", async () => {
    const mine = await newTask(world);
    const hidden = await newTask(
      world,
      { departmentId: world.departmentB, teamId: undefined, assigneeIds: [], primaryId: undefined },
      world.admin,
    );

    await expect(
      addDependency(mine, hidden, ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "TASK_NOT_FOUND" });
  });
});
