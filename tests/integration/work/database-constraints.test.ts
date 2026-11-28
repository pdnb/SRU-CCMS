/**
 * The database is the last line of defence for task integrity and audit
 * history, so these rules are verified with raw writes that bypass services.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { createActor, seedIdentityData } from "../helpers/seed";
import { resetDatabaseRows } from "../helpers/work";

describe("work management database constraints", () => {
  let actorId: string;
  let departmentId: string;
  let personnelId: string;
  let workflowId: string;
  let taskId: string;
  let sequence = 0;

  const newTask = (data: Record<string, unknown> = {}) =>
    prisma.task.create({
      data: {
        taskNo: `TSK-2570-${String((sequence += 1)).padStart(6, "0")}`,
        title: "งานทดสอบ",
        departmentId,
        approvalWorkflowId: workflowId,
        createdById: actorId,
        ...data,
      },
    });

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    await resetDatabaseRows();
    actorId = await createActor();
    departmentId = (await prisma.department.create({ data: { code: "IT", name: "งานไอที" } })).id;
    personnelId = (
      await prisma.personnel.create({
        data: { employeeCode: "E-1", firstName: "ก", lastName: "ข", displayName: "ก ข" },
      })
    ).id;
    workflowId = (
      await prisma.approvalWorkflow.create({ data: { code: "WF", name: "ขั้นตอนทดสอบ" } })
    ).id;
    taskId = (await newTask()).id;
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it.each([
    ["progress above 100", { progress: 101 }],
    ["negative progress", { progress: -1 }],
    [
      "a due date before the start date",
      { startDate: new Date("2027-01-02"), dueDate: new Date("2027-01-01") },
    ],
    ["a negative evidence requirement", { minEvidenceCount: -1 }],
    ["COMPLETED without a completion time", { status: "COMPLETED" }],
    ["a completion time on an unfinished task", { completedAt: new Date() }],
  ])("rejects a task with %s", async (_label, data) => {
    await expect(newTask(data)).rejects.toThrow(/constraint/i);
  });

  it("allows only one active primary assignee per task", async () => {
    const other = await prisma.personnel.create({
      data: { employeeCode: "E-2", firstName: "ค", lastName: "ง", displayName: "ค ง" },
    });
    await prisma.taskAssignee.create({
      data: { taskId, personnelId, isPrimary: true, assignedById: actorId },
    });

    await expect(
      prisma.taskAssignee.create({
        data: { taskId, personnelId: other.id, isPrimary: true, assignedById: actorId },
      }),
    ).rejects.toThrow(/unique/i);
  });

  it("allows a person to be actively assigned only once, but keeps past rows", async () => {
    const data = { taskId, personnelId, assignedById: actorId };
    await prisma.taskAssignee.create({
      data: { ...data, removedAt: new Date(), removedById: actorId },
    });
    await prisma.taskAssignee.create({ data });

    await expect(prisma.taskAssignee.create({ data })).rejects.toThrow(/unique/i);
  });

  it("rejects a task that depends on itself", async () => {
    await expect(
      prisma.taskDependency.create({ data: { taskId, dependsOnTaskId: taskId } }),
    ).rejects.toThrow(/constraint/i);
  });

  it("keeps status history immutable", async () => {
    const row = await prisma.taskStatusHistory.create({
      data: { taskId, toStatus: "DRAFT", actorId },
    });

    await expect(
      prisma.taskStatusHistory.update({ where: { id: row.id }, data: { note: "แก้ย้อนหลัง" } }),
    ).rejects.toThrow(/append-only/i);
    await expect(prisma.taskStatusHistory.delete({ where: { id: row.id } })).rejects.toThrow(
      /append-only/i,
    );
  });

  it("keeps progress reports and comments immutable", async () => {
    const update = await prisma.taskUpdate.create({
      data: { taskId, authorId: actorId, progressBefore: 0, progressAfter: 10, note: "เริ่มแล้ว" },
    });
    const comment = await prisma.taskComment.create({
      data: { taskId, authorId: actorId, body: "ความคิดเห็น" },
    });

    await expect(prisma.taskUpdate.delete({ where: { id: update.id } })).rejects.toThrow(
      /append-only/i,
    );
    await expect(
      prisma.taskComment.update({ where: { id: comment.id }, data: { body: "เปลี่ยน" } }),
    ).rejects.toThrow(/append-only/i);
  });

  const pendingApproval = () =>
    prisma.taskApproval.create({
      data: {
        taskId,
        round: 1,
        stepOrder: 1,
        stepName: "หัวหน้างาน",
        approverType: "SUPERVISOR",
        submittedById: actorId,
      },
    });

  it("requires an approver and time on a decided approval", async () => {
    const row = await pendingApproval();

    await expect(
      prisma.taskApproval.update({ where: { id: row.id }, data: { status: "APPROVED" } }),
    ).rejects.toThrow(/constraint/i);
  });

  it("requires a comment when work is returned", async () => {
    const row = await pendingApproval();

    await expect(
      prisma.taskApproval.update({
        where: { id: row.id },
        data: { status: "RETURNED", decidedById: actorId, decidedAt: new Date() },
      }),
    ).rejects.toThrow(/constraint/i);
  });

  it("freezes an approval once it is decided and never deletes it", async () => {
    const row = await pendingApproval();
    await prisma.taskApproval.update({
      where: { id: row.id },
      data: { status: "APPROVED", decidedById: actorId, decidedAt: new Date() },
    });

    await expect(
      prisma.taskApproval.update({ where: { id: row.id }, data: { comment: "แก้ภายหลัง" } }),
    ).rejects.toThrow(/immutable/i);
    await expect(prisma.taskApproval.delete({ where: { id: row.id } })).rejects.toThrow(
      /immutable/i,
    );
  });

  it("requires a role only on ROLE approval steps", async () => {
    await expect(
      prisma.approvalWorkflowStep.create({
        data: { workflowId, stepOrder: 1, name: "ไม่มีบทบาท", approverType: "ROLE" },
      }),
    ).rejects.toThrow(/constraint/i);
  });

  it("allows only one default approval workflow", async () => {
    await prisma.approvalWorkflow.create({ data: { code: "WF_A", name: "ก", isDefault: true } });

    await expect(
      prisma.approvalWorkflow.create({ data: { code: "WF_B", name: "ข", isDefault: true } }),
    ).rejects.toThrow(/unique/i);
  });
});
