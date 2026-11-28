/**
 * Server Actions are public HTTP endpoints. Only the Next.js request context
 * and the Auth.js cookie lookup are replaced; everything else is real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { ActionState } from "@/modules/identity/action-state";
import {
  addCommentAction,
  decideApprovalAction,
  deleteAttachmentAction,
  pauseTaskAction,
  reportProgressAction,
  startReviewAction,
  startTaskAction,
  submitTaskAction,
} from "@/modules/work-management/actions/execution-actions";
import {
  createProjectAction,
  createWorkPlanAction,
  setProjectStatusAction,
  setWorkPlanStatusAction,
  updateProjectAction,
  updateWorkPlanAction,
} from "@/modules/work-management/actions/planning-actions";
import {
  addDependencyAction,
  cancelTaskAction,
  createTaskAction,
  publishTaskAction,
  removeDependencyAction,
  setAssigneesAction,
  updateTaskAction,
} from "@/modules/work-management/actions/task-actions";
import {
  createWorkflowAction,
  updateWorkflowAction,
} from "@/modules/work-management/actions/workflow-actions";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, makeUser, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { currentStep, newTask, taskRow } from "../helpers/work-flows";
import { getTaskDetail } from "@/modules/work-management/task-query-service";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

type Action = (previous: ActionState, formData: FormData) => Promise<ActionState>;

const mutations: Array<[string, Action]> = Object.entries({
  createTaskAction,
  updateTaskAction,
  publishTaskAction,
  setAssigneesAction,
  cancelTaskAction,
  addDependencyAction,
  removeDependencyAction,
  startTaskAction,
  pauseTaskAction,
  reportProgressAction,
  submitTaskAction,
  addCommentAction,
  startReviewAction,
  decideApprovalAction,
  deleteAttachmentAction,
  createWorkPlanAction,
  updateWorkPlanAction,
  setWorkPlanStatusAction,
  createProjectAction,
  updateProjectAction,
  setProjectStatusAction,
  createWorkflowAction,
  updateWorkflowAction,
});

const run = (action: Action, fields: Record<string, string | string[]> = {}) => {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const item of [value].flat()) formData.append(key, item);
  }
  return action({ status: "idle" }, formData);
};

const signIn = (userId: string) => {
  session.current = { user: { id: userId, sessionVersion: 0 } };
};

describe("work management Server Actions (PostgreSQL)", () => {
  let world: WorkWorld;

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    session.current = null;
    world = await createWorkWorld();
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it.each(mutations)("%s rejects an anonymous caller", async (_name, action) => {
    await expect(run(action)).resolves.toEqual({ status: "error", message: "กรุณาเข้าสู่ระบบ" });
  });

  it.each(mutations)("%s rejects a role without the permission", async (_name, action) => {
    signIn((await makeUser([["SERVICE_USER", "ALL"]])).userId);

    await expect(run(action)).resolves.toEqual({
      status: "error",
      message: "คุณไม่มีสิทธิ์ดำเนินการนี้",
    });
  });

  it("rejects a malformed record id without a server error", async () => {
    signIn(world.admin);

    await expect(run(startTaskAction, { taskId: "1 OR 1=1" })).resolves.toEqual({
      status: "error",
      message: "รหัสอ้างอิงไม่ถูกต้อง",
    });
  });

  it("takes a task from creation to verified completion through the actions", async () => {
    signIn(world.head.userId);
    const form = {
      title: "ติดตั้งจุดกระจายสัญญาณ",
      departmentId: world.departmentA,
      teamId: world.teamA,
      priority: "HIGH",
      minEvidenceCount: "0",
      primaryId: world.staff.personnelId,
      assigneeIds: [world.colleague.personnelId],
    };
    await expect(run(createTaskAction, form)).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
    const { id: taskId, status } = await prisma.task.findFirstOrThrow();
    expect(status).toBe("ASSIGNED");
    expect(await prisma.taskAssignee.count({ where: { taskId } })).toBe(2);

    const ok = { status: "success" };
    signIn(world.staff.userId);
    await expect(run(startTaskAction, { taskId })).resolves.toMatchObject(ok);
    await expect(
      run(reportProgressAction, { taskId, progress: "50", note: "ติดตั้งแล้ว 2 จุด" }),
    ).resolves.toMatchObject(ok);
    await expect(run(submitTaskAction, { taskId, note: "ครบแล้ว" })).resolves.toMatchObject(ok);

    // Staff cannot approve their own work through the action either.
    await expect(
      run(decideApprovalAction, {
        taskId,
        approvalId: (await currentStep(taskId)).id,
        decision: "APPROVE",
      }),
    ).resolves.toEqual({ status: "error", message: "คุณไม่มีสิทธิ์ดำเนินการนี้" });

    signIn(world.head.userId);
    await expect(run(startReviewAction, { taskId })).resolves.toMatchObject(ok);
    await expect(
      run(decideApprovalAction, {
        taskId,
        approvalId: (await currentStep(taskId)).id,
        decision: "RETURN",
        comment: "ขอผลทดสอบสัญญาณ",
      }),
    ).resolves.toMatchObject(ok);
    expect((await taskRow(taskId)).status).toBe("REVISION_REQUIRED");

    signIn(world.staff.userId);
    await run(startTaskAction, { taskId });
    await run(addCommentAction, { taskId, body: "แนบผลทดสอบแล้ว" });
    await run(submitTaskAction, { taskId });

    signIn(world.head.userId);
    await expect(
      run(decideApprovalAction, {
        taskId,
        approvalId: (await currentStep(taskId)).id,
        decision: "APPROVE",
      }),
    ).resolves.toMatchObject(ok);

    expect(await taskRow(taskId)).toMatchObject({
      status: "COMPLETED",
      completedById: world.head.userId,
    });
    const audit = await prisma.auditLog.findMany({ where: { entityId: taskId } });
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "work.task.created",
        "work.task.status_changed",
        "work.task.progress",
        "work.task.returned",
        "work.task.commented",
        "work.task.approved",
      ]),
    );
    expect(audit.every((row) => row.actorUserId !== null)).toBe(true);
  });

  it("shows task creation as the first timeline entry", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const taskId = await newTask(world, {
        assigneeIds: [world.staff.personnelId, world.colleague.personnelId],
      });

      const detail = await getTaskDetail(taskId, await loadWorkContext(world.head.userId));

      expect(detail.timeline[0]?.title).toBe("สร้างงาน (มอบหมายแล้ว)");
    }
  });

  it("returns validation messages without writing", async () => {
    signIn(world.head.userId);

    await expect(
      run(createTaskAction, {
        title: "ก",
        departmentId: world.departmentA,
        priority: "NORMAL",
        minEvidenceCount: "0",
      }),
    ).resolves.toEqual({ status: "error", message: "ชื่อต้องมีอย่างน้อย 3 ตัวอักษร" });
    expect(await prisma.task.count()).toBe(0);
  });

  it("builds approval steps from the numbered form rows", async () => {
    signIn(world.admin);
    const deputyRole = await prisma.role.findUniqueOrThrow({
      where: { code: "DEPUTY_DIRECTOR" },
    });

    await expect(
      run(createWorkflowAction, {
        code: "two",
        name: "สองขั้น",
        isActive: "on",
        stepName_1: "หัวหน้างาน",
        stepType_1: "SUPERVISOR",
        stepName_2: "รองผู้อำนวยการ",
        stepType_2: "ROLE",
        stepRole_2: deputyRole.id,
        stepName_3: "",
        stepType_3: "SUPERVISOR",
      }),
    ).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });

    const workflow = await prisma.approvalWorkflow.findUniqueOrThrow({
      where: { code: "TWO" },
      include: { steps: { orderBy: { stepOrder: "asc" } } },
    });
    expect(workflow.steps.map((step) => [step.stepOrder, step.approverType])).toEqual([
      [1, "SUPERVISOR"],
      [2, "ROLE"],
    ]);
  });
});
