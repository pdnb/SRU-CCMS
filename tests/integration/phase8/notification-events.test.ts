/** Who is told about what, and only after the change really happened (ADR-0010 §1). */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  addTicketComment,
  assignTicket,
  closeWithoutConfirmation,
  confirmTicket,
  createTicket,
  escalateTicket,
  rejectResolution,
  resolveTicket,
  startTicket,
} from "@/modules/helpdesk/ticket-service";
import {
  countUnread,
  listNotifications,
  markAllRead,
  markRead,
} from "@/modules/notification/query-service";
import {
  createRecord,
  decideRecord,
  submitRecord,
} from "@/modules/personnel-workload/record-service";
import { decideApproval } from "@/modules/work-management/approval-service";
import { startTask, submitTask } from "@/modules/work-management/task-execution-service";
import {
  cancelTask,
  createTask,
  publishTask,
  setAssignees,
} from "@/modules/work-management/task-service";
import { seedIdentityData } from "../helpers/seed";
import { as, createPhase6World, day, TODAY, type Phase6World } from "../helpers/phase6";
import { makeUser, resetDatabaseRows, type Member } from "../helpers/work";

let world: Phase6World;
let requester: Member;
let ticketCategory: string;

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createPhase6World();
  requester = await makeUser([["SERVICE_USER", "SELF"]]);
  ticketCategory = (
    await prisma.ticketCategory.create({
      data: { code: "NETWORK", name: "เครือข่าย", departmentId: world.departmentA },
    })
  ).id;
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

/** Recipients of one type, as a sorted list of user ids. */
async function recipients(type: string, entityId?: string): Promise<string[]> {
  const rows = await prisma.notification.findMany({
    where: { type: type as never, entityId },
    select: { userId: true },
  });
  return rows.map((row) => row.userId).sort();
}

const ids = (...userIds: string[]) => [...userIds].sort();

const newTask = async (over: { asDraft?: boolean; assignees?: Member[] } = {}) => {
  const assignees = over.assignees ?? [world.staff, world.colleague];
  return createTask(
    {
      title: "ตรวจสอบสวิตช์",
      departmentId: world.departmentA,
      assigneeIds: assignees.map((member) => member.personnelId),
      primaryId: assignees[0]?.personnelId,
      priority: "NORMAL",
      minEvidenceCount: 0,
      asDraft: over.asDraft ?? false,
    } as Parameters<typeof createTask>[0],
    ...(await as(world.head.userId)),
  );
};

async function submitted(): Promise<string> {
  const id = await newTask();
  await startTask(id, ...(await as(world.staff.userId)));
  await submitTask(id, {}, ...(await as(world.staff.userId)));
  return id;
}

const decide = async (taskId: string, decision: "APPROVE" | "RETURN") => {
  const approval = await prisma.taskApproval.findFirstOrThrow({
    where: { taskId, status: "PENDING" },
  });
  await decideApproval(
    taskId,
    { approvalId: approval.id, decision, comment: "เหตุผลภายใน-ลับ" },
    ...(await as(world.head.userId)),
  );
};

describe("task notifications", () => {
  it("tells new assignees, never the person who assigned them", async () => {
    const id = await newTask({ assignees: [world.head, world.staff] });

    await expect(recipients("TASK_ASSIGNED", id)).resolves.toEqual(ids(world.staff.userId));
    const row = await prisma.notification.findFirstOrThrow({ where: { entityId: id } });
    expect(row).toMatchObject({ category: "TASK", linkPath: `/work/tasks/${id}` });
    expect(row.body).toContain("ตรวจสอบสวิตช์");
  });

  it("says nothing about a draft until it is published", async () => {
    const id = await newTask({ asDraft: true });
    await expect(recipients("TASK_ASSIGNED", id)).resolves.toEqual([]);

    await publishTask(id, ...(await as(world.head.userId)));

    await expect(recipients("TASK_ASSIGNED", id)).resolves.toEqual(
      ids(world.staff.userId, world.colleague.userId),
    );
  });

  it("tells only the people added by a reassignment", async () => {
    const id = await newTask({ assignees: [world.staff] });
    await prisma.notification.deleteMany();

    await setAssignees(
      id,
      {
        assigneeIds: [world.staff.personnelId, world.colleague.personnelId],
        primaryId: world.staff.personnelId,
      },
      ...(await as(world.head.userId)),
    );

    await expect(recipients("TASK_ASSIGNED", id)).resolves.toEqual(ids(world.colleague.userId));
  });

  it("asks exactly the people who may approve to review a submission", async () => {
    const id = await submitted();

    const asked = await recipients("TASK_SUBMITTED", id);
    expect(asked).toContain(world.head.userId);
    for (const excluded of [world.staff, world.colleague, world.outsider]) {
      expect(asked).not.toContain(excluded.userId);
    }
    expect(asked).not.toContain(world.auditor.userId);
  });

  it("does not ask a reviewer of another unit, nor one who did the work", async () => {
    // Both hold the review permission; only their authority over this task differs.
    const elsewhere = await makeUser([["DEPARTMENT_HEAD", "DEPARTMENT"]], {
      departmentId: world.departmentB,
    });
    const working = await makeUser([["DEPARTMENT_HEAD", "DEPARTMENT"]], {
      departmentId: world.departmentA,
    });
    const id = await newTask({ assignees: [world.staff, working] });
    await startTask(id, ...(await as(world.staff.userId)));

    await submitTask(id, {}, ...(await as(world.staff.userId)));

    const asked = await recipients("TASK_SUBMITTED", id);
    expect(asked).toContain(world.head.userId);
    expect(asked).not.toContain(elsewhere.userId);
    expect(asked).not.toContain(working.userId);
  });

  it("tells assignees about a return without copying the reviewer's comment", async () => {
    const id = await submitted();
    await decide(id, "RETURN");

    await expect(recipients("TASK_RETURNED", id)).resolves.toEqual(
      ids(world.staff.userId, world.colleague.userId),
    );
    const texts = await prisma.notification.findMany({ select: { title: true, body: true } });
    expect(JSON.stringify(texts)).not.toContain("เหตุผลภายใน-ลับ");
  });

  it("tells assignees, but not the approver, that work was completed", async () => {
    const id = await submitted();
    await decide(id, "APPROVE");

    await expect(recipients("TASK_COMPLETED", id)).resolves.toEqual(
      ids(world.staff.userId, world.colleague.userId),
    );
  });

  it("tells assignees when their task is cancelled", async () => {
    const id = await newTask();

    await cancelTask(id, "ซ้ำ", ...(await as(world.head.userId)));

    await expect(recipients("TASK_CANCELLED", id)).resolves.toEqual(
      ids(world.staff.userId, world.colleague.userId),
    );
  });

  it("skips accounts that are no longer active", async () => {
    await prisma.user.update({
      where: { id: world.colleague.userId },
      data: { status: "INACTIVE" },
    });

    const id = await newTask();

    await expect(recipients("TASK_ASSIGNED", id)).resolves.toEqual(ids(world.staff.userId));
  });

  it("creates nothing when the change is refused", async () => {
    const id = await newTask();
    await prisma.task.update({ where: { id }, data: { minEvidenceCount: 1 } });
    await startTask(id, ...(await as(world.staff.userId)));

    await expect(submitTask(id, {}, ...(await as(world.staff.userId)))).rejects.toMatchObject({
      code: "EVIDENCE_REQUIRED",
    });
    await expect(recipients("TASK_SUBMITTED", id)).resolves.toEqual([]);
  });
});

const fileTicket = async () =>
  createTicket(
    {
      title: "อินเทอร์เน็ตใช้งานไม่ได้",
      description: "รายละเอียด-ลับ",
      categoryId: ticketCategory,
      priority: "NORMAL",
    },
    ...(await as(requester.userId)),
  );

async function inProgress(): Promise<string> {
  const id = await fileTicket();
  await assignTicket(
    id,
    { personnelId: world.staff.personnelId },
    ...(await as(world.head.userId)),
  );
  await startTicket(id, ...(await as(world.staff.userId)));
  return id;
}

const resolve = async (id: string) =>
  resolveTicket(id, "เปลี่ยนสาย", ...(await as(world.staff.userId)));

describe("ticket notifications", () => {
  it("tells the unit's ticket managers about a new ticket", async () => {
    const id = await fileTicket();

    const told = await recipients("TICKET_CREATED", id);
    expect(told).toContain(world.head.userId);
    expect(told).not.toContain(world.outsider.userId);
    expect(told).not.toContain(requester.userId);
  });

  it("follows the ticket between assignee and requester", async () => {
    const id = await inProgress();
    await expect(recipients("TICKET_ASSIGNED", id)).resolves.toEqual(ids(world.staff.userId));

    await resolve(id);
    await expect(recipients("TICKET_RESOLVED", id)).resolves.toEqual(ids(requester.userId));

    await rejectResolution(id, "ยังใช้ไม่ได้", ...(await as(requester.userId)));
    await expect(recipients("TICKET_REOPENED", id)).resolves.toEqual(ids(world.staff.userId));

    await resolve(id);
    await confirmTicket(id, { rating: 5 }, ...(await as(requester.userId)));
    await expect(recipients("TICKET_CLOSED", id)).resolves.toEqual(ids(world.staff.userId));
  });

  it("tells both sides when a manager closes without confirmation", async () => {
    const id = await inProgress();
    await resolve(id);

    await closeWithoutConfirmation(id, "ผู้แจ้งไม่ตอบ", ...(await as(world.head.userId)));

    await expect(recipients("TICKET_CLOSED", id)).resolves.toEqual(
      ids(requester.userId, world.staff.userId),
    );
  });

  it("tells managers about an escalation", async () => {
    const id = await inProgress();

    await escalateTicket(id, "ต้องใช้อุปกรณ์ใหม่", ...(await as(world.staff.userId)));

    await expect(recipients("TICKET_ESCALATED", id)).resolves.toContain(world.head.userId);
  });

  it("never tells the requester about an internal note", async () => {
    const id = await inProgress();

    await addTicketComment(
      id,
      { body: "บันทึกภายใน-ลับ", isInternal: true },
      ...(await as(world.head.userId)),
    );
    await expect(recipients("TICKET_COMMENTED", id)).resolves.toEqual(ids(world.staff.userId));

    await prisma.notification.deleteMany();
    await addTicketComment(
      id,
      { body: "กำลังเข้าตรวจสอบ", isInternal: false },
      ...(await as(world.staff.userId)),
    );
    await expect(recipients("TICKET_COMMENTED", id)).resolves.toEqual(ids(requester.userId));
  });

  it("never copies descriptions or notes into a notification", async () => {
    const id = await inProgress();
    await addTicketComment(
      id,
      { body: "บันทึกภายใน-ลับ", isInternal: true },
      ...(await as(world.head.userId)),
    );

    const texts = await prisma.notification.findMany({ select: { title: true, body: true } });
    expect(JSON.stringify(texts)).not.toMatch(/ลับ/);
  });
});

describe("workload notifications", () => {
  async function submittedRecord(): Promise<string> {
    const id = await createRecord(
      {
        periodId: world.period,
        itemId: world.teaching,
        activityDate: day("2026-03-01"),
        title: "อบรมการใช้งานอีเมล",
        quantity: "3",
      },
      ...(await as(world.staff.userId)),
      TODAY,
    );
    await submitRecord(id, ...(await as(world.staff.userId)), TODAY);
    return id;
  }

  it("asks eligible verifiers, then tells the owner the outcome", async () => {
    // Holds the verify permission, but over another unit.
    const elsewhere = await makeUser([["DEPARTMENT_HEAD", "DEPARTMENT"]], {
      departmentId: world.departmentB,
    });
    const id = await submittedRecord();

    const asked = await recipients("WORKLOAD_SUBMITTED", id);
    expect(asked).toContain(world.head.userId);
    expect(asked).not.toContain(elsewhere.userId);
    expect(asked).not.toContain(world.staff.userId);
    expect(asked).not.toContain(world.colleague.userId);

    const approval = await prisma.workloadApproval.findFirstOrThrow({
      where: { recordId: id, status: "PENDING" },
    });
    await decideRecord(
      id,
      { approvalId: approval.id, decision: "VERIFY" },
      ...(await as(world.head.userId)),
    );

    await expect(recipients("WORKLOAD_DECIDED", id)).resolves.toEqual(ids(world.staff.userId));
  });
});

describe("a user's own notifications", () => {
  it("lists, counts and marks only the viewer's own", async () => {
    await newTask();
    const [, staff] = await as(world.staff.userId);
    const [, colleague] = await as(world.colleague.userId);

    await expect(countUnread(staff.userId)).resolves.toBe(1);
    const mine = await listNotifications(staff.userId, { page: 1, pageSize: 20 });
    expect(mine.total).toBe(1);
    const theirs = await listNotifications(colleague.userId, { page: 1, pageSize: 20 });

    await expect(markRead(staff.userId, theirs.rows[0]!.id)).rejects.toMatchObject({
      code: "NOTIFICATION_NOT_FOUND",
      httpStatus: 404,
    });
    await expect(markRead(staff.userId, mine.rows[0]!.id)).resolves.toMatchObject({
      linkPath: mine.rows[0]!.linkPath,
    });
    await expect(countUnread(staff.userId)).resolves.toBe(0);
    await expect(countUnread(colleague.userId)).resolves.toBe(1);

    await expect(markAllRead(colleague.userId)).resolves.toBe(1);
    await expect(
      listNotifications(colleague.userId, { page: 1, pageSize: 20, unreadOnly: true }),
    ).resolves.toMatchObject({ total: 0 });
  });
});
