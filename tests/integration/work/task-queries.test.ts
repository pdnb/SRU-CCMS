/**
 * Lists, detail timeline and dashboard. Acceptance: "Audit history is
 * available." (PostgreSQL)
 */
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { createLocalStorage } from "@/lib/storage/local-storage";
import { canViewTask, visibleTaskWhere } from "@/modules/work-management/access";
import { uploadAttachment } from "@/modules/work-management/attachment-service";
import { addComment } from "@/modules/work-management/comment-service";
import { getTaskDashboard } from "@/modules/work-management/dashboard-service";
import { taskListQuerySchema } from "@/modules/work-management/schemas";
import {
  reportProgress,
  startTask,
  submitTask,
} from "@/modules/work-management/task-execution-service";
import { getTaskDetail, queryTasks } from "@/modules/work-management/task-query-service";
import { setAssignees, updateTask } from "@/modules/work-management/task-service";
import { accessShape } from "@/modules/work-management/task-transaction";
import { pdfBytes } from "../../fixtures/files";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, day, makeUser, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { as, decide, newTask, submittedTask } from "../helpers/work-flows";

const TODAY = day("2026-11-27");

describe("task queries, timeline and dashboard", () => {
  let world: WorkWorld;

  const context = async (userId: string) => (await as(userId))[1];
  const list = async (userId: string, params: Record<string, string> = {}) =>
    queryTasks(await context(userId), taskListQuerySchema.parse(params), TODAY);
  const idsFor = async (userId: string, params: Record<string, string> = {}) =>
    (await list(userId, params)).rows.map((row) => row.id).sort();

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

  it("keeps the database visibility filter identical to the pure rule for every user", async () => {
    await newTask(world);
    await newTask(world, { teamId: undefined, assigneeIds: [], primaryId: undefined });
    await newTask(
      world,
      {
        departmentId: world.departmentB,
        teamId: undefined,
        assigneeIds: [world.outsider.personnelId],
        primaryId: world.outsider.personnelId,
      },
      world.admin,
    );
    const mixed = await makeUser(
      [
        ["STAFF", "SELF"],
        ["TEAM_LEADER", "TEAM"],
      ],
      { departmentId: world.departmentB },
    );
    const tasks = await prisma.task.findMany({
      include: { assignees: { where: { removedAt: null } } },
    });

    const users = [
      world.admin,
      world.head.userId,
      world.leader.userId,
      world.staff.userId,
      world.colleague.userId,
      world.outsider.userId,
      world.deputy.userId,
      mixed.userId,
    ];
    for (const userId of users) {
      const ctx = await context(userId);
      const fromRule = tasks.filter((task) => canViewTask(ctx, accessShape(task))).map((t) => t.id);
      const fromQuery = (
        await prisma.task.findMany({ where: visibleTaskWhere(ctx), select: { id: true } })
      ).map((t) => t.id);

      expect(fromQuery.sort(), userId).toEqual(fromRule.sort());
    }
  });

  it("searches, filters, sorts and paginates on the server", async () => {
    const alpha = await newTask(world, { title: "ติดตั้งเครื่องแม่ข่าย", priority: "URGENT" });
    const beta = await newTask(world, { title: "ตรวจสอบสำรองข้อมูล", dueDate: day("2026-11-01") });
    const gamma = await newTask(world, {
      title: "จัดอบรม",
      assigneeIds: [world.colleague.personnelId],
      primaryId: world.colleague.personnelId,
      dueDate: day("2026-12-15"),
    });
    const admin = world.admin;

    expect(await idsFor(admin, { q: "สำรอง" })).toEqual([beta]);
    expect(await idsFor(admin, { priority: "URGENT" })).toEqual([alpha]);
    expect(await idsFor(admin, { overdue: "1" })).toEqual([beta]);
    expect(await idsFor(admin, { departmentId: world.departmentB })).toEqual([]);
    expect(await idsFor(world.colleague.userId, { view: "mine" })).toEqual([gamma]);
    expect(await idsFor(world.head.userId, { view: "created" })).toEqual(
      [alpha, beta, gamma].sort(),
    );

    const sorted = await list(admin, { sort: "dueDate", order: "asc", pageSize: "5" });
    // Tasks without a due date sort last.
    expect(sorted.rows.map((row) => row.id)).toEqual([beta, gamma, alpha]);
    expect(sorted.rows[0]).toMatchObject({ overdue: true, primaryName: expect.any(String) });
    expect((await list(admin, { pageSize: "5", page: "2" })).rows).toHaveLength(0);
  });

  it("ignores junk query parameters instead of failing", () => {
    expect(
      taskListQuerySchema.parse({ status: "HACKED", page: "-4", departmentId: "x", sort: "id" }),
    ).toMatchObject({ status: "ALL", page: 1, departmentId: undefined, sort: "createdAt" });
  });

  it("builds one chronological timeline from every kind of activity", async () => {
    const storage = createLocalStorage(await mkdtemp(path.join(os.tmpdir(), "sru-tl-")));
    const taskId = await newTask(world);
    await updateTask(
      taskId,
      {
        title: "ชื่อปรับปรุง",
        departmentId: world.departmentA,
        teamId: world.teamA,
        priority: "HIGH",
        minEvidenceCount: 0,
        approvalWorkflowId: world.workflowId,
      },
      ...(await as(world.head.userId)),
    );
    await setAssignees(
      taskId,
      {
        assigneeIds: [world.staff.personnelId, world.colleague.personnelId],
        primaryId: world.staff.personnelId,
      },
      ...(await as(world.head.userId)),
    );
    await startTask(taskId, ...(await as(world.staff.userId)));
    await reportProgress(
      taskId,
      { progress: 60, note: "ครึ่งทาง" },
      ...(await as(world.staff.userId)),
    );
    await uploadAttachment(
      taskId,
      { kind: "EVIDENCE", fileName: "รูป.pdf", bytes: pdfBytes() },
      ...(await as(world.staff.userId)),
      storage,
    );
    await addComment(taskId, "ดีมาก", ...(await as(world.head.userId)));
    await submitTask(taskId, {}, ...(await as(world.staff.userId)));
    await decide(taskId, world.head.userId, "APPROVE", "ผ่าน");

    const detail = await getTaskDetail(taskId, await context(world.head.userId));

    expect(new Set(detail.timeline.map((entry) => entry.kind))).toEqual(
      new Set(["status", "progress", "comment", "approval", "attachment", "assignment", "change"]),
    );
    const times = detail.timeline.map((entry) => entry.at.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(detail.timeline.every((entry) => entry.actorName.length > 0)).toBe(true);
    expect(detail.timeline.find((entry) => entry.kind === "approval")).toMatchObject({
      note: "ผ่าน",
    });
    expect(detail.attachments).toHaveLength(1);
    expect(detail.approvals).toMatchObject([{ status: "APPROVED" }]);
  });

  it("hides the detail of an invisible task as not found", async () => {
    const taskId = await newTask(world);

    await expect(getTaskDetail(taskId, await context(world.outsider.userId))).rejects.toMatchObject(
      { code: "TASK_NOT_FOUND" },
    );
  });

  it("offers each viewer only the actions they can actually perform", async () => {
    const taskId = await submittedTask(world);
    const actionsFor = async (userId: string) =>
      (await getTaskDetail(taskId, await context(userId))).actions;

    expect(await actionsFor(world.staff.userId)).toMatchObject({
      decisionApprovalId: null,
      canSubmit: false,
      canEdit: false,
      canCancel: false,
      canComment: true,
    });
    expect(await actionsFor(world.head.userId)).toMatchObject({
      decisionApprovalId: expect.any(String),
      canStartReview: true,
      canCancel: true,
    });
  });

  it("summarises only visible database records on the dashboard", async () => {
    await newTask(world, { dueDate: day("2026-11-20"), priority: "URGENT" });
    await newTask(world, {
      dueDate: day("2026-12-01"),
      assigneeIds: [world.colleague.personnelId],
      primaryId: world.colleague.personnelId,
    });
    const reviewing = await submittedTask(world);
    const done = await submittedTask(world);
    await decide(done, world.head.userId);

    const head = await getTaskDashboard(await context(world.head.userId), TODAY);
    expect(head.total).toBe(4);
    expect(head.byStatus).toMatchObject({ ASSIGNED: 2, SUBMITTED: 1, COMPLETED: 1, CANCELLED: 0 });
    expect(head.openByPriority).toMatchObject({ URGENT: 1, NORMAL: 2 });
    expect(head.overdueCount).toBe(1);
    expect(head.dueSoonCount).toBe(1);
    expect(head.myOpenCount).toBe(0);
    expect(head.reviewQueue.map((row) => row.id)).toEqual([reviewing]);
    expect(head.recentActivity.length).toBeGreaterThan(0);

    const colleague = await getTaskDashboard(await context(world.colleague.userId), TODAY);
    expect(colleague).toMatchObject({ total: 1, overdueCount: 0, myOpenCount: 1 });
    expect(colleague.reviewQueue).toEqual([]);

    const outsider = await getTaskDashboard(await context(world.outsider.userId), TODAY);
    expect(outsider).toMatchObject({ total: 0, recentActivity: [] });
  });
});
