/**
 * Acceptance: "Supervisors can review and return work" and "Completed work can
 * be verified." (PostgreSQL)
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  decideApproval,
  listReviewQueue,
  startReview,
} from "@/modules/work-management/approval-service";
import { createRole, deleteRole } from "@/modules/identity/role-service";
import { startTask, submitTask } from "@/modules/work-management/task-execution-service";
import { createWorkflow, updateWorkflow } from "@/modules/work-management/workflow-service";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, makeUser, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { as, currentStep, decide, newTask, submittedTask, taskRow } from "../helpers/work-flows";

describe("supervisor review and approval", () => {
  let world: WorkWorld;

  const roleId = async (code: string) =>
    (await prisma.role.findUniqueOrThrow({ where: { code } })).id;

  const twoLevelWorkflow = async () =>
    createWorkflow(
      {
        code: "TWO_LEVEL",
        name: "สองระดับ",
        isActive: true,
        isDefault: false,
        steps: [
          { name: "หัวหน้างาน", approverType: "SUPERVISOR" },
          { name: "รองผู้อำนวยการ", approverType: "ROLE", roleId: await roleId("DEPUTY_DIRECTOR") },
        ],
      },
      ...(await as(world.admin)),
    );

  const approvalsOf = (taskId: string) =>
    prisma.taskApproval.findMany({
      where: { taskId },
      orderBy: [{ round: "asc" }, { stepOrder: "asc" }],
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

  it("completes only through approval and records approver, time and comment", async () => {
    const taskId = await submittedTask(world);

    await startReview(taskId, ...(await as(world.head.userId)));
    expect((await taskRow(taskId)).status).toBe("REVIEWING");

    await decide(taskId, world.head.userId, "APPROVE", "ตรวจแล้วเรียบร้อย");

    const task = await taskRow(taskId);
    expect(task).toMatchObject({ status: "COMPLETED", completedById: world.head.userId });
    expect(task.completedAt).toBeInstanceOf(Date);
    const [approval] = await approvalsOf(taskId);
    expect(approval).toMatchObject({
      status: "APPROVED",
      decidedById: world.head.userId,
      submittedById: world.staff.userId,
      comment: "ตรวจแล้วเรียบร้อย",
    });
    expect(approval!.decidedAt).toBeInstanceOf(Date);
    expect(
      await prisma.auditLog.count({ where: { entityId: taskId, action: "work.task.approved" } }),
    ).toBe(1);
  });

  it("returns work with a comment, then accepts a resubmission, keeping both rounds", async () => {
    const taskId = await submittedTask(world);

    await expect(decide(taskId, world.head.userId, "RETURN")).rejects.toMatchObject({
      code: "COMMENT_REQUIRED",
    });
    await decide(taskId, world.head.userId, "RETURN", "ขาดภาพถ่ายหลังติดตั้ง");
    expect((await taskRow(taskId)).status).toBe("REVISION_REQUIRED");

    await startTask(taskId, ...(await as(world.staff.userId)));
    await submitTask(taskId, { note: "แนบเพิ่มแล้ว" }, ...(await as(world.staff.userId)));
    await decide(taskId, world.head.userId);

    expect(await taskRow(taskId)).toMatchObject({ status: "COMPLETED", submissionRound: 2 });
    expect(await approvalsOf(taskId)).toMatchObject([
      { round: 1, status: "RETURNED", comment: "ขาดภาพถ่ายหลังติดตั้ง" },
      { round: 2, status: "APPROVED" },
    ]);
    const trail = await prisma.taskStatusHistory.findMany({
      where: { taskId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(trail.map((row) => row.toStatus)).toEqual([
      "ASSIGNED",
      "IN_PROGRESS",
      "SUBMITTED",
      "REVIEWING",
      "REVISION_REQUIRED",
      "IN_PROGRESS",
      "SUBMITTED",
      "REVIEWING",
      "COMPLETED",
    ]);
  });

  it.each(["colleague", "outsider", "staff"] as const)(
    "refuses a decision from %s",
    async (who) => {
      const taskId = await submittedTask(world);

      await expect(decide(taskId, world[who].userId)).rejects.toMatchObject({
        httpStatus: expect.any(Number),
      });
      expect((await taskRow(taskId)).status).toBe("SUBMITTED");
    },
  );

  it("refuses a supervisor of another department", async () => {
    const taskId = await submittedTask(world);
    const otherHead = await makeUser([["DEPARTMENT_HEAD", "DEPARTMENT"]], {
      departmentId: world.departmentB,
    });

    await expect(decide(taskId, otherHead.userId)).rejects.toMatchObject({
      code: "TASK_NOT_FOUND",
    });
  });

  it("refuses self-approval even for a supervisor who is also an assignee", async () => {
    const taskId = await submittedTask(world, {
      assigneeIds: [world.staff.personnelId, world.leader.personnelId],
    });

    await expect(decide(taskId, world.leader.userId)).rejects.toMatchObject({
      code: "SELF_APPROVAL",
    });
  });

  it("still refuses self-approval after the approver's personnel record is suspended", async () => {
    const taskId = await newTask(
      world,
      {
        teamId: undefined,
        assigneeIds: [world.staff.personnelId, world.deputy.personnelId],
      },
      world.admin,
    );
    await startTask(taskId, ...(await as(world.staff.userId)));
    await submitTask(taskId, {}, ...(await as(world.staff.userId)));
    await prisma.personnel.update({
      where: { id: world.deputy.personnelId },
      data: { status: "INACTIVE" },
    });

    await expect(decide(taskId, world.deputy.userId)).rejects.toMatchObject({
      code: "SELF_APPROVAL",
    });
    expect(await listReviewQueue((await as(world.deputy.userId))[1])).toEqual([]);
    expect((await taskRow(taskId)).status).toBe("SUBMITTED");
  });

  it("lets the leader of the task's team review it", async () => {
    const taskId = await submittedTask(world);

    await decide(taskId, world.leader.userId);

    expect((await taskRow(taskId)).status).toBe("COMPLETED");
  });

  it("walks a multi-level workflow in order with distinct, qualified approvers", async () => {
    const workflowId = await twoLevelWorkflow();
    const taskId = await submittedTask(world, { approvalWorkflowId: workflowId });
    const [first, second] = await approvalsOf(taskId);

    // The deputy may not jump ahead to the second step.
    await expect(
      decideApproval(
        taskId,
        { approvalId: second!.id, decision: "APPROVE" },
        ...(await as(world.deputy.userId)),
      ),
    ).rejects.toMatchObject({ code: "STALE_APPROVAL" });

    await decide(taskId, world.head.userId);
    expect((await taskRow(taskId)).status).toBe("REVIEWING");

    // A department head does not hold the named role, nor may decide twice.
    await expect(decide(taskId, world.head.userId)).rejects.toMatchObject({ httpStatus: 403 });
    // A stale screen cannot decide an already-decided step.
    await expect(
      decideApproval(
        taskId,
        { approvalId: first!.id, decision: "APPROVE" },
        ...(await as(world.deputy.userId)),
      ),
    ).rejects.toMatchObject({ code: "STALE_APPROVAL" });

    await decide(taskId, world.deputy.userId);
    expect(await taskRow(taskId)).toMatchObject({
      status: "COMPLETED",
      completedById: world.deputy.userId,
    });
  });

  it("refuses one person deciding two steps of a round", async () => {
    const workflowId = await twoLevelWorkflow();
    const taskId = await submittedTask(world, { approvalWorkflowId: workflowId });
    const dual = await makeUser([["DEPUTY_DIRECTOR", "ALL"]]);

    await decide(taskId, dual.userId);

    await expect(decide(taskId, dual.userId)).rejects.toMatchObject({ code: "ALREADY_DECIDED" });
  });

  it("cancels later steps when an earlier step returns the work", async () => {
    const workflowId = await twoLevelWorkflow();
    const taskId = await submittedTask(world, { approvalWorkflowId: workflowId });

    await decide(taskId, world.head.userId, "RETURN", "แก้ไขรายงาน");

    expect((await approvalsOf(taskId)).map((row) => row.status)).toEqual(["RETURNED", "CANCELLED"]);
  });

  it("applies only one of two simultaneous decisions on the same step", async () => {
    const taskId = await submittedTask(world);
    const { id } = await currentStep(taskId);

    const results = await Promise.allSettled([
      decideApproval(
        taskId,
        { approvalId: id, decision: "APPROVE" },
        ...(await as(world.head.userId)),
      ),
      decideApproval(
        taskId,
        { approvalId: id, decision: "RETURN", comment: "ส่งกลับ" },
        ...(await as(world.leader.userId)),
      ),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("keeps in-flight steps unchanged when the workflow is reconfigured", async () => {
    const workflowId = await twoLevelWorkflow();
    const taskId = await submittedTask(world, { approvalWorkflowId: workflowId });

    await updateWorkflow(
      workflowId,
      {
        code: "TWO_LEVEL",
        name: "เหลือระดับเดียว",
        isActive: true,
        isDefault: false,
        steps: [{ name: "ผู้ตรวจใหม่", approverType: "SUPERVISOR" }],
      },
      ...(await as(world.admin)),
    );

    expect((await approvalsOf(taskId)).map((row) => row.stepName)).toEqual([
      "หัวหน้างาน",
      "รองผู้อำนวยการ",
    ]);
  });

  it("only configures workflows with permission and capable roles", async () => {
    const input = {
      code: "BAD",
      name: "ใช้ไม่ได้",
      isActive: true,
      isDefault: false,
      steps: [{ name: "เจ้าหน้าที่", approverType: "ROLE" as const, roleId: await roleId("STAFF") }],
    };

    await expect(createWorkflow(input, ...(await as(world.admin)))).rejects.toMatchObject({
      code: "ROLE_CANNOT_REVIEW",
    });
    await expect(createWorkflow(input, ...(await as(world.head.userId)))).rejects.toMatchObject({
      httpStatus: 403,
    });
    await expect(
      createWorkflow({ ...input, steps: [] }, ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "WORKFLOW_STEPS_REQUIRED" });
  });

  it("keeps a role that an approval step still names", async () => {
    const admin = (await as(world.admin))[0];
    const custom = await createRole(
      {
        code: "QUALITY_REVIEWER",
        name: "ผู้ตรวจคุณภาพ",
        permissionCodes: ["work.tasks.read", "work.tasks.review"],
      },
      admin,
    );
    await createWorkflow(
      {
        code: "QUALITY",
        name: "ตรวจคุณภาพ",
        isActive: true,
        isDefault: false,
        steps: [{ name: "คุณภาพ", approverType: "ROLE", roleId: custom }],
      },
      ...(await as(world.admin)),
    );

    await expect(deleteRole(custom, admin)).rejects.toMatchObject({
      code: "ROLE_IN_WORKFLOW",
    });
    await prisma.approvalWorkflow.deleteMany({ where: { code: "QUALITY" } });
    await prisma.role.delete({ where: { id: custom } });
  });

  it("moves the default flag to exactly one active workflow", async () => {
    const input = {
      code: "NEW_DEFAULT",
      name: "ค่าเริ่มต้นใหม่",
      isActive: true,
      isDefault: true,
      steps: [{ name: "หัวหน้างาน", approverType: "SUPERVISOR" as const }],
    };

    const id = await createWorkflow(input, ...(await as(world.admin)));

    expect(await prisma.approvalWorkflow.findMany({ where: { isDefault: true } })).toMatchObject([
      { id },
    ]);
    await expect(
      updateWorkflow(id, { ...input, isDefault: false }, ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "DEFAULT_WORKFLOW_REQUIRED" });
  });

  it("lists in the review queue only what the user may decide now", async () => {
    const taskId = await submittedTask(world);
    const queueOf = async (userId: string) =>
      (await listReviewQueue((await as(userId))[1])).map((row) => row.id);

    expect(await queueOf(world.head.userId)).toEqual([taskId]);
    expect(await queueOf(world.leader.userId)).toEqual([taskId]);
    expect(await queueOf(world.staff.userId)).toEqual([]);
    expect(await queueOf(world.colleague.userId)).toEqual([]);

    await decide(taskId, world.head.userId);
    expect(await queueOf(world.leader.userId)).toEqual([]);
  });
});
