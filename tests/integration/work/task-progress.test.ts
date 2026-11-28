/** Acceptance: "Staff can report progress." (PostgreSQL) */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { addComment } from "@/modules/work-management/comment-service";
import {
  pauseTask,
  reportProgress,
  startTask,
  submitTask,
} from "@/modules/work-management/task-execution-service";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, makeUser, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { as, newTask, taskRow } from "../helpers/work-flows";

describe("progress reporting", () => {
  let world: WorkWorld;
  let taskId: string;

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    world = await createWorkWorld();
    taskId = await newTask(world, {
      assigneeIds: [world.staff.personnelId, world.colleague.personnelId],
    });
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("lets any assignee start and report progress with a note", async () => {
    await startTask(taskId, ...(await as(world.colleague.userId)));
    await reportProgress(
      taskId,
      { progress: 40, note: "เดินสายแล้ว" },
      ...(await as(world.staff.userId)),
    );
    await reportProgress(
      taskId,
      { progress: 70, note: "ติดตั้งอุปกรณ์" },
      ...(await as(world.colleague.userId)),
    );

    expect(await taskRow(taskId)).toMatchObject({ status: "IN_PROGRESS", progress: 70 });
    const updates = await prisma.taskUpdate.findMany({
      where: { taskId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(updates).toMatchObject([
      { progressBefore: 0, progressAfter: 40, authorId: world.staff.userId },
      { progressBefore: 40, progressAfter: 70, authorId: world.colleague.userId },
    ]);
    expect(
      await prisma.auditLog.count({ where: { entityId: taskId, action: "work.task.progress" } }),
    ).toBe(2);
  });

  it("does not complete or submit a task at 100 percent", async () => {
    await startTask(taskId, ...(await as(world.staff.userId)));

    await reportProgress(taskId, { progress: 100, note: "ครบ" }, ...(await as(world.staff.userId)));

    expect(await taskRow(taskId)).toMatchObject({ status: "IN_PROGRESS", completedAt: null });
  });

  it("only accepts progress while the work is in progress", async () => {
    const report = async () =>
      reportProgress(taskId, { progress: 10, note: "ลอง" }, ...(await as(world.staff.userId)));

    await expect(report()).rejects.toMatchObject({ code: "INVALID_TASK_STATUS" });
    await startTask(taskId, ...(await as(world.staff.userId)));
    await pauseTask(taskId, "รออุปกรณ์", ...(await as(world.staff.userId)));
    expect((await taskRow(taskId)).status).toBe("WAITING");
    await expect(report()).rejects.toMatchObject({ code: "INVALID_TASK_STATUS" });
    await startTask(taskId, ...(await as(world.staff.userId)));
    await expect(report()).resolves.toBeUndefined();
  });

  it.each(["head", "leader", "outsider"] as const)(
    "refuses progress from %s, who is not an assignee",
    async (who) => {
      await startTask(taskId, ...(await as(world.staff.userId)));

      await expect(
        reportProgress(taskId, { progress: 50, note: "แทน" }, ...(await as(world[who].userId))),
      ).rejects.toMatchObject({ httpStatus: who === "outsider" ? 404 : 403 });
    },
  );

  it("stops an assignee whose personnel record is no longer active", async () => {
    await prisma.personnel.update({
      where: { id: world.staff.personnelId },
      data: { status: "INACTIVE" },
    });

    await expect(startTask(taskId, ...(await as(world.staff.userId)))).rejects.toMatchObject({
      httpStatus: expect.any(Number),
    });
    expect((await taskRow(taskId)).status).toBe("ASSIGNED");
  });

  it("lets only the primary responsible person submit", async () => {
    await startTask(taskId, ...(await as(world.staff.userId)));

    await expect(
      submitTask(taskId, {}, ...(await as(world.colleague.userId))),
    ).rejects.toMatchObject({ code: "PRIMARY_ONLY" });

    await submitTask(taskId, { note: "ส่งตรวจ" }, ...(await as(world.staff.userId)));
    expect(await taskRow(taskId)).toMatchObject({
      status: "SUBMITTED",
      progress: 100,
      submissionRound: 1,
      completedAt: null,
    });
  });

  it("applies only one of two simultaneous submissions", async () => {
    await startTask(taskId, ...(await as(world.staff.userId)));
    const worker = await as(world.staff.userId);

    const results = await Promise.allSettled([
      submitTask(taskId, {}, ...worker),
      submitTask(taskId, {}, ...worker),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await prisma.taskApproval.count({ where: { taskId } })).toBe(1);
  });

  it("waits for a concurrent change and then judges the task's new state", async () => {
    await startTask(taskId, ...(await as(world.staff.userId)));
    const worker = await as(world.staff.userId);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked: () => void = () => undefined;
    const isLocked = new Promise<void>((resolve) => (locked = resolve));

    // Another request holds the task and cancels it before committing.
    const cancelling = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${taskId}::uuid FOR UPDATE`;
        await tx.task.update({
          where: { id: taskId },
          data: { status: "CANCELLED", cancelledAt: new Date() },
        });
        locked();
        await held;
      },
      { timeout: 10_000 },
    );
    await isLocked;

    let settled = false;
    const reporting = reportProgress(taskId, { progress: 80, note: "แข่งกัน" }, ...worker)
      .then(
        () => "accepted",
        (error: { code?: string }) => error.code,
      )
      .finally(() => (settled = true));
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(settled).toBe(false);
    release();
    await cancelling;

    expect(await reporting).toBe("INVALID_TASK_STATUS");
    expect(await prisma.taskUpdate.count({ where: { taskId } })).toBe(0);
  });

  it("records comments from anyone who can see the task and may comment", async () => {
    await addComment(taskId, "ขอรายละเอียดเพิ่ม", ...(await as(world.head.userId)));
    await addComment(taskId, "รับทราบ", ...(await as(world.staff.userId)));

    expect(await prisma.taskComment.count({ where: { taskId } })).toBe(2);
    await expect(
      addComment(taskId, "แอบดู", ...(await as(world.outsider.userId))),
    ).rejects.toMatchObject({ code: "TASK_NOT_FOUND" });

    const auditor = await makeUser([["AUDITOR", "ALL"]]);
    await expect(
      addComment(taskId, "ผู้ตรวจสอบ", ...(await as(auditor.userId))),
    ).rejects.toMatchObject({ httpStatus: 403 });
  });
});
