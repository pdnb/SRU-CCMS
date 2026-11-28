import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { saveSlaPolicy, saveTicketCategory } from "@/modules/helpdesk/config-service";
import {
  getTicketDetail,
  listAssignableStaff,
  queryTickets,
  ticketSummary,
} from "@/modules/helpdesk/ticket-query-service";
import {
  addTicketComment,
  assignTicket,
  cancelTicket,
  closeWithoutConfirmation,
  confirmTicket,
  createTicket,
  escalateTicket,
  pauseTicket,
  reclassifyTicket,
  rejectResolution,
  resolveTicket,
  resumeTicket,
  startTicket,
  type CreateTicketInput,
} from "@/modules/helpdesk/ticket-service";
import { ticketListQuerySchema } from "@/modules/helpdesk/schemas";
import { seedIdentityData } from "../helpers/seed";
import {
  as,
  createServiceWorld,
  minute,
  resetDatabaseRows,
  type ServiceWorld,
} from "../helpers/service";
import { makeUser } from "../helpers/work";

let world: ServiceWorld;

const row = (id: string) => prisma.ticket.findUniqueOrThrow({ where: { id } });

async function file(
  overrides: Partial<CreateTicketInput> = {},
  userId = world.requester,
  now = minute(0),
): Promise<string> {
  return createTicket(
    {
      title: "อินเทอร์เน็ตใช้งานไม่ได้",
      description: "ห้อง 301 ต่อเครือข่ายไม่ได้",
      categoryId: world.category,
      priority: "NORMAL",
      ...overrides,
    },
    ...(await as(userId)),
    now,
  );
}

const assign = async (id: string, personnelId = world.staff.personnelId, at = 5) =>
  assignTicket(id, { personnelId }, ...(await as(world.leader.userId)), minute(at));

/** NEW → IN_PROGRESS at minute 10. */
async function inProgress(overrides: Partial<CreateTicketInput> = {}): Promise<string> {
  const id = await file(overrides);
  await assign(id);
  await startTicket(id, ...(await as(world.staff.userId)), minute(10));
  return id;
}

async function resolved(): Promise<string> {
  const id = await inProgress();
  await resolveTicket(id, "เปลี่ยนสาย LAN", ...(await as(world.staff.userId)), minute(100));
  return id;
}

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createServiceWorld();
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

describe("filing a ticket", () => {
  it("numbers it, routes it by category and snapshots the SLA", async () => {
    const ticket = await row(await file());

    expect(ticket).toMatchObject({
      ticketNo: "TKT-2570-000001",
      status: "NEW",
      requesterId: world.requester,
      departmentId: world.departmentA,
      teamId: world.teamA,
      responseDueAt: minute(60),
      resolutionDueAt: minute(480),
    });
  });

  it("issues unique numbers to concurrent requests", async () => {
    const ids = await Promise.all(Array.from({ length: 8 }, () => file()));
    const numbers = await Promise.all(ids.map(async (id) => (await row(id)).ticketNo));

    expect(new Set(numbers).size).toBe(8);
  });

  it("starts the history and the audit trail", async () => {
    const id = await file();

    await expect(prisma.ticketHistory.findMany({ where: { ticketId: id } })).resolves.toEqual([
      expect.objectContaining({ action: "CREATED", toStatus: "NEW", actorId: world.requester }),
    ]);
    await expect(
      prisma.auditLog.count({ where: { action: "helpdesk.ticket.created", entityId: id } }),
    ).resolves.toBe(1);
  });

  it("has no deadline when no policy applies", async () => {
    const ticket = await row(await file({ priority: "URGENT" }));

    expect(ticket).toMatchObject({ slaPolicyId: null, resolutionDueAt: null });
  });

  it("refuses a closed category", async () => {
    await prisma.ticketCategory.update({
      where: { id: world.category },
      data: { isActive: false },
    });

    await expect(file()).rejects.toMatchObject({ code: "CATEGORY_UNAVAILABLE" });
  });

  it("refuses an asset the requester cannot see", async () => {
    const asset = await prisma.asset.create({
      data: {
        assetCode: "AST-X",
        name: "เครื่องของคนอื่น",
        categoryId: world.assetCategory,
        departmentId: world.departmentA,
        createdById: world.admin,
      },
    });

    await expect(file({ assetId: asset.id })).rejects.toMatchObject({ code: "ASSET_NOT_FOUND" });
    await prisma.asset.update({
      where: { id: asset.id },
      data: { holderPersonnelId: world.staff.personnelId },
    });
    await expect(file({ assetId: asset.id }, world.staff.userId)).resolves.toEqual(
      expect.any(String),
    );
  });

  it("is refused without the permission", async () => {
    await expect(file({}, world.auditor.userId)).rejects.toMatchObject({ httpStatus: 403 });
  });
});

describe("visibility", () => {
  const visibleTo = async (userId: string) => {
    const [, context] = await as(userId);
    const result = await queryTickets(context, ticketListQuerySchema.parse({}), minute(1));
    return result.rows.map((ticket) => ticket.id);
  };

  it("shows service users only their own tickets", async () => {
    const id = await file();
    const other = await makeUser([["SERVICE_USER", "ALL"]]);

    await expect(visibleTo(world.requester)).resolves.toEqual([id]);
    await expect(visibleTo(other.userId)).resolves.toEqual([]);
    await expect(getTicketDetail(id, (await as(other.userId))[1])).rejects.toMatchObject({
      code: "TICKET_NOT_FOUND",
    });
  });

  it("follows the handling unit of the ticket", async () => {
    const id = await file();

    for (const userId of [
      world.head.userId,
      world.leader.userId,
      world.auditor.userId,
      world.deputy.userId,
    ]) {
      await expect(visibleTo(userId)).resolves.toEqual([id]);
    }
    // SELF scope staff see nothing until it is theirs.
    await expect(visibleTo(world.staff.userId)).resolves.toEqual([]);
    await assign(id);
    await expect(visibleTo(world.staff.userId)).resolves.toEqual([id]);
    await expect(visibleTo(world.colleague.userId)).resolves.toEqual([]);
  });

  it("keeps the database filter consistent with the detail check", async () => {
    const mine = await file();
    const elsewhere = await file({ categoryId: world.categoryB });

    for (const userId of [
      world.requester,
      world.head.userId,
      world.leader.userId,
      world.staff.userId,
      world.outsider.userId,
      world.admin,
    ]) {
      const listed = await visibleTo(userId);
      const [, context] = await as(userId);
      for (const id of [mine, elsewhere]) {
        const opens = await getTicketDetail(id, context).then(
          () => true,
          () => false,
        );
        expect({ userId, id, opens }).toEqual({ userId, id, opens: listed.includes(id) });
      }
    }
  });
});

describe("assignment", () => {
  it("assigns one current person and keeps the history", async () => {
    const id = await file();
    await assign(id);
    await assign(id, world.colleague.personnelId, 6);

    const rows = await prisma.ticketAssignment.findMany({
      where: { ticketId: id },
      orderBy: { assignedAt: "asc" },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ endedAt: minute(6), endedById: world.leader.userId });
    expect(rows[1]).toMatchObject({ personnelId: world.colleague.personnelId, endedAt: null });
    expect((await row(id)).status).toBe("ASSIGNED");
  });

  it("is limited to managers of the handling unit", async () => {
    const id = await file({ categoryId: world.categoryB });

    await expect(assign(id)).rejects.toMatchObject({ code: "TICKET_NOT_FOUND" });
    await expect(
      assignTicket(
        id,
        { personnelId: world.staff.personnelId },
        ...(await as(world.auditor.userId)),
      ),
    ).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("limits a team leader to people of the team", async () => {
    const id = await file();

    await expect(assign(id, world.outsider.personnelId)).rejects.toMatchObject({
      code: "ASSIGNEE_OUT_OF_SCOPE",
    });
  });

  it("requires someone who can actually work the ticket", async () => {
    const id = await file();
    const noRole = await makeUser([["AUDITOR", "ALL"]]);

    await expect(
      assignTicket(id, { personnelId: noRole.personnelId }, ...(await as(world.deputy.userId))),
    ).rejects.toMatchObject({ code: "ASSIGNEE_CANNOT_WORK" });
  });

  it("offers only people who may be assigned", async () => {
    const id = await file();
    const [, context] = await as(world.leader.userId);
    const options = await listAssignableStaff(id, context);

    expect(options.map((person) => person.id).sort()).toEqual(
      [world.leader.personnelId, world.staff.personnelId, world.colleague.personnelId].sort(),
    );
  });
});

describe("work and resolution", () => {
  it("lets only the assignee work the ticket", async () => {
    const id = await file();
    await assign(id);

    await expect(startTicket(id, ...(await as(world.leader.userId)))).rejects.toMatchObject({
      code: "NOT_ASSIGNEE",
    });
  });

  it("records the first response once", async () => {
    const id = await inProgress();
    await addTicketComment(
      id,
      { body: "กำลังตรวจ", isInternal: false },
      ...(await as(world.staff.userId)),
      minute(20),
    );

    expect((await row(id)).firstRespondedAt).toEqual(minute(10));
  });

  it("counts a public staff reply, not an internal note or the requester", async () => {
    const id = await file();
    await assign(id);
    const staff = await as(world.staff.userId);

    await addTicketComment(
      id,
      { body: "เพิ่มเติม", isInternal: false },
      ...(await as(world.requester)),
      minute(6),
    );
    await addTicketComment(id, { body: "บันทึก", isInternal: true }, ...staff, minute(7));
    expect((await row(id)).firstRespondedAt).toBeNull();

    await addTicketComment(id, { body: "รับเรื่องแล้ว", isInternal: false }, ...staff, minute(8));
    expect((await row(id)).firstRespondedAt).toEqual(minute(8));
  });

  it("stops the resolution clock while waiting", async () => {
    const id = await inProgress();
    const staff = await as(world.staff.userId);

    await pauseTicket(id, "รออะไหล่", ...staff, minute(100));
    expect(await row(id)).toMatchObject({ status: "WAITING", waitingSince: minute(100) });

    await resumeTicket(id, ...staff, minute(400));
    expect(await row(id)).toMatchObject({
      status: "IN_PROGRESS",
      waitingSince: null,
      resolutionDueAt: minute(780),
    });
  });

  it("requires a reason to wait and a solution to resolve", async () => {
    const id = await inProgress();
    const staff = await as(world.staff.userId);

    await expect(pauseTicket(id, " ", ...staff)).rejects.toMatchObject({ code: "REASON_REQUIRED" });
    await expect(resolveTicket(id, "", ...staff)).rejects.toMatchObject({
      code: "RESOLUTION_REQUIRED",
    });
  });

  it("does not resolve a ticket that was never started", async () => {
    const id = await file();
    await assign(id);

    await expect(
      resolveTicket(id, "เสร็จ", ...(await as(world.staff.userId))),
    ).rejects.toMatchObject({ code: "INVALID_TICKET_STATUS" });
  });

  it("lets only one of two simultaneous resolutions win", async () => {
    const id = await inProgress();
    const staff = await as(world.staff.userId);

    const results = await Promise.allSettled([
      resolveTicket(id, "วิธีที่หนึ่ง", ...staff),
      resolveTicket(id, "วิธีที่สอง", ...staff),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
});

describe("user confirmation", () => {
  it("closes with the requester's rating", async () => {
    const id = await resolved();
    await confirmTicket(
      id,
      { rating: 5, comment: "รวดเร็ว" },
      ...(await as(world.requester)),
      minute(120),
    );

    expect(await row(id)).toMatchObject({
      status: "CLOSED",
      closedById: world.requester,
      satisfactionRating: 5,
      satisfactionComment: "รวดเร็ว",
      closedWithoutConfirmation: false,
    });
  });

  it("cannot be given by anyone but the requester", async () => {
    const id = await resolved();

    for (const userId of [world.staff.userId, world.leader.userId, world.admin]) {
      await expect(confirmTicket(id, { rating: 5 }, ...(await as(userId)))).rejects.toMatchObject({
        code: "NOT_REQUESTER",
      });
    }
  });

  it("cannot be given by a requester who resolved it", async () => {
    const id = await inProgress();
    await prisma.ticket.update({ where: { id }, data: { requesterId: world.staff.userId } });
    const staff = await as(world.staff.userId);
    await resolveTicket(id, "แก้แล้ว", ...staff);

    await expect(confirmTicket(id, { rating: 5 }, ...staff)).rejects.toMatchObject({
      code: "OWN_RESOLUTION",
    });
  });

  it("reopens a rejected resolution and keeps the original deadline", async () => {
    const id = await resolved();
    await rejectResolution(id, "ยังใช้ไม่ได้", ...(await as(world.requester)), minute(900));

    expect(await row(id)).toMatchObject({
      status: "IN_PROGRESS",
      reopenCount: 1,
      resolvedAt: null,
      resolutionDueAt: minute(480),
    });
  });

  it("lets a manager close without confirmation, with a reason and no rating", async () => {
    const id = await resolved();
    const leader = await as(world.leader.userId);

    await expect(closeWithoutConfirmation(id, "", ...leader)).rejects.toMatchObject({
      code: "REASON_REQUIRED",
    });
    await closeWithoutConfirmation(id, "ติดต่อผู้แจ้งไม่ได้", ...leader);
    expect(await row(id)).toMatchObject({
      status: "CLOSED",
      closedWithoutConfirmation: true,
      satisfactionRating: null,
    });
  });

  it("never lets the resolver close it on the requester's behalf", async () => {
    const id = await inProgress();
    await assign(id, world.leader.personnelId, 20);
    const leader = await as(world.leader.userId);
    await resolveTicket(id, "แก้แล้ว", ...leader);

    await expect(closeWithoutConfirmation(id, "ปิด", ...leader)).rejects.toMatchObject({
      code: "OWN_RESOLUTION",
    });
  });

  it("leaves a closed ticket unchangeable, even directly in the database", async () => {
    const id = await resolved();
    await confirmTicket(id, { rating: 4 }, ...(await as(world.requester)));

    await expect(
      addTicketComment(id, { body: "อีกเรื่อง", isInternal: false }, ...(await as(world.requester))),
    ).rejects.toMatchObject({ code: "TICKET_CLOSED" });
    await expect(prisma.ticket.update({ where: { id }, data: { title: "แก้" } })).rejects.toThrow(
      /immutable/,
    );
  });
});

describe("escalation, reclassification and cancellation", () => {
  it("escalates with a reason up to level three", async () => {
    const id = await inProgress();
    const staff = await as(world.staff.userId);

    for (let level = 0; level < 3; level += 1) await escalateTicket(id, "ต้องการผู้เชี่ยวชาญ", ...staff);

    expect((await row(id)).escalationLevel).toBe(3);
    await expect(escalateTicket(id, "อีกครั้ง", ...staff)).rejects.toMatchObject({
      code: "ESCALATION_LIMIT",
    });
  });

  it("is not available to bystanders", async () => {
    const id = await inProgress();

    await expect(escalateTicket(id, "เร่ง", ...(await as(world.requester)))).rejects.toMatchObject({
      httpStatus: 403,
    });
  });

  it("recalculates deadlines when priority changes", async () => {
    const id = await file();
    await reclassifyTicket(
      id,
      { categoryId: world.category, priority: "HIGH", reason: "กระทบการสอน" },
      ...(await as(world.leader.userId)),
      minute(15),
    );

    expect(await row(id)).toMatchObject({
      priority: "HIGH",
      responseDueAt: minute(30),
      resolutionDueAt: minute(240),
    });
  });

  it("cannot erase a missed deadline by lowering the priority", async () => {
    const id = await file({ priority: "HIGH" });
    await reclassifyTicket(
      id,
      { categoryId: world.category, priority: "LOW", reason: "ปรับ" },
      ...(await as(world.leader.userId)),
      minute(300),
    );

    expect(await row(id)).toMatchObject({
      responseDueAt: minute(30),
      resolutionDueAt: minute(240),
    });
  });

  it("reroutes to the unit of the new category", async () => {
    const id = await file();
    await reclassifyTicket(
      id,
      { categoryId: world.categoryB, priority: "NORMAL", reason: "เป็นปัญหาซอฟต์แวร์" },
      ...(await as(world.leader.userId)),
    );

    expect(await row(id)).toMatchObject({ departmentId: world.departmentB, teamId: null });
  });

  it("lets a requester withdraw only an untouched ticket", async () => {
    const untouched = await file();
    const taken = await file();
    await assign(taken);
    const requester = await as(world.requester);

    await cancelTicket(untouched, "แก้ได้เองแล้ว", ...requester);
    expect((await row(untouched)).status).toBe("CANCELLED");
    await expect(cancelTicket(taken, "ยกเลิก", ...requester)).rejects.toMatchObject({
      httpStatus: 403,
    });
    await cancelTicket(taken, "แจ้งซ้ำ", ...(await as(world.leader.userId)));
    await expect(
      prisma.ticketAssignment.count({ where: { ticketId: taken, endedAt: null } }),
    ).resolves.toBe(0);
  });
});

describe("tracking a ticket end to end", () => {
  it("hides internal notes and staff reasons from the requester", async () => {
    const id = await inProgress();
    const staff = await as(world.staff.userId);
    await addTicketComment(id, { body: "รหัสตู้สื่อสาร 99", isInternal: true }, ...staff);
    await addTicketComment(id, { body: "จะเข้าไปตรวจบ่ายนี้", isInternal: false }, ...staff);
    await escalateTicket(id, "เหตุผลภายใน", ...staff);

    const requesterView = await getTicketDetail(id, (await as(world.requester))[1]);
    const text = JSON.stringify([requesterView.comments, requesterView.timeline]);
    expect(text).toContain("จะเข้าไปตรวจบ่ายนี้");
    expect(text).not.toContain("รหัสตู้สื่อสาร 99");
    expect(text).not.toContain("เหตุผลภายใน");

    const staffView = await getTicketDetail(id, staff[1]);
    expect(JSON.stringify([staffView.comments, staffView.timeline])).toContain("เหตุผลภายใน");
  });

  it("does not let a requester write internal notes", async () => {
    const id = await file();

    await expect(
      addTicketComment(id, { body: "ลับ", isInternal: true }, ...(await as(world.requester))),
    ).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("shows every step in order with the person and time", async () => {
    const id = await resolved();
    await confirmTicket(id, { rating: 5 }, ...(await as(world.requester)), minute(120));

    const detail = await getTicketDetail(id, (await as(world.requester))[1], minute(121));

    expect(detail.timeline.map((entry) => entry.toStatus ?? entry.action)).toEqual([
      "NEW",
      "ASSIGNED",
      "ASSIGNED",
      "IN_PROGRESS",
      "RESOLVED",
      "CLOSED",
    ]);
    expect(detail.timeline.every((entry) => entry.actorName)).toBe(true);
    expect(detail.sla).toEqual({ response: "MET", resolution: "MET" });
  });

  it("finds overdue tickets and summarises what the viewer can see", async () => {
    const late = await file({ priority: "HIGH" });
    await file();
    const waitingInTime = await inProgress({ priority: "HIGH" });
    await pauseTicket(waitingInTime, "รอผู้แจ้ง", ...(await as(world.staff.userId)), minute(20));
    const [, context] = await as(world.leader.userId);

    // At minute 300 both HIGH deadlines passed, but one clock stopped in time.
    // The untouched NORMAL ticket has missed its response deadline.
    const result = await queryTickets(
      context,
      ticketListQuerySchema.parse({ overdue: "1", priority: "HIGH" }),
      minute(300),
    );
    expect(result.rows.map((ticket) => ticket.id)).toEqual([late]);

    await expect(ticketSummary(context, minute(300))).resolves.toMatchObject({
      open: 3,
      overdue: 2,
      unassigned: 2,
    });
  });

  it("searches, filters and paginates on the server", async () => {
    await file({ title: "เครื่องพิมพ์เสีย" });
    for (let index = 0; index < 5; index += 1) await file();
    const [, context] = await as(world.admin);

    const found = await queryTickets(context, ticketListQuerySchema.parse({ q: "พิมพ์" }));
    expect(found.total).toBe(1);

    const page = await queryTickets(
      context,
      ticketListQuerySchema.parse({ pageSize: "5", page: "2", sort: "ticketNo", order: "asc" }),
    );
    expect(page).toMatchObject({ total: 6, totalPages: 2 });
    expect(page.rows.map((ticket) => ticket.ticketNo)).toEqual(["TKT-2570-000006"]);
  });
});

describe("helpdesk configuration", () => {
  const category = () => ({
    code: "HARDWARE",
    name: "ฮาร์ดแวร์",
    departmentId: world.departmentA,
    isActive: true,
  });

  it("requires the configuration permission with organisation-wide scope", async () => {
    const scoped = await makeUser([["SUPER_ADMIN", "DEPARTMENT"]], {
      departmentId: world.departmentA,
    });

    for (const userId of [world.head.userId, scoped.userId]) {
      await expect(
        saveTicketCategory(null, category(), ...(await as(userId))),
      ).rejects.toMatchObject({ httpStatus: 403 });
    }
    await expect(saveTicketCategory(null, category(), ...(await as(world.admin)))).resolves.toEqual(
      expect.any(String),
    );
  });

  it("requires the team to belong to the handling department", async () => {
    await expect(
      saveTicketCategory(
        null,
        { ...category(), departmentId: world.departmentB, teamId: world.teamA },
        ...(await as(world.admin)),
      ),
    ).rejects.toMatchObject({ code: "TEAM_DEPARTMENT_MISMATCH" });
  });

  it("allows one active policy per priority and scope", async () => {
    await expect(
      saveSlaPolicy(
        null,
        {
          name: "ซ้ำ",
          priority: "HIGH",
          responseMinutes: 10,
          resolutionMinutes: 20,
          isActive: true,
        },
        ...(await as(world.admin)),
      ),
    ).rejects.toMatchObject({ code: "SLA_DUPLICATE" });
  });

  it("applies a category policy to new tickets only", async () => {
    const before = await file();
    await saveSlaPolicy(
      null,
      {
        name: "เครือข่าย",
        priority: "NORMAL",
        categoryId: world.category,
        responseMinutes: 15,
        resolutionMinutes: 120,
        isActive: true,
      },
      ...(await as(world.admin)),
    );

    expect((await row(await file())).resolutionDueAt).toEqual(minute(120));
    expect((await row(before)).resolutionDueAt).toEqual(minute(480));
  });
});
