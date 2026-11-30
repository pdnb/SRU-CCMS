import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { cancelDuty, createDuty, listDuties } from "@/modules/calendar/duty-service";
import {
  cancelEvent,
  createEvent,
  getEvent,
  updateEvent,
  type EventInput,
} from "@/modules/calendar/event-service";
import { getCalendarMonth } from "@/modules/calendar/calendar-service";
import { seedIdentityData } from "../helpers/seed";
import {
  as,
  bkk,
  createPhase7World,
  day,
  NOW,
  resetDatabaseRows,
  seedTask,
  TODAY,
  type Phase7World,
} from "../helpers/phase7";

let world: Phase7World;

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createPhase7World();
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const meeting = (over: Partial<EventInput> = {}): EventInput => ({
  title: "ประชุมศูนย์",
  category: "MEETING",
  visibility: "ORGANIZATION",
  startsAt: bkk("2026-03-20T09:00:00"),
  endsAt: bkk("2026-03-20T10:00:00"),
  allDay: false,
  ...over,
});

const departmentMeeting = (departmentId: string, over: Partial<EventInput> = {}) =>
  meeting({ visibility: "DEPARTMENT", departmentId, ...over });

const march = async (userId: string, over: Record<string, unknown> = {}) => {
  const [, context] = await as(userId);
  const result = await getCalendarMonth({ month: "2026-03", ...over }, context, TODAY);
  return result.items;
};

describe("calendar events", () => {
  it("creates an event with an audit entry", async () => {
    const id = await createEvent(meeting(), ...(await as(world.admin)));

    await expect(prisma.calendarEvent.findUniqueOrThrow({ where: { id } })).resolves.toMatchObject({
      title: "ประชุมศูนย์",
      status: "SCHEDULED",
      createdById: world.admin,
    });
    await expect(
      prisma.auditLog.count({ where: { action: "calendar.event.created", entityId: id } }),
    ).resolves.toBe(1);
  });

  it("stores an all-day event from midnight to midnight in Bangkok", async () => {
    const id = await createEvent(
      meeting({
        allDay: true,
        startsAt: bkk("2026-03-20T13:00:00"),
        endsAt: bkk("2026-03-21T08:00:00"),
      }),
      ...(await as(world.admin)),
    );
    const row = await prisma.calendarEvent.findUniqueOrThrow({ where: { id } });

    expect(row.startsAt).toEqual(bkk("2026-03-20T00:00:00"));
    expect(row.endsAt).toEqual(bkk("2026-03-22T00:00:00"));
  });

  it("rejects an end before the start", async () => {
    await expect(
      createEvent(meeting({ endsAt: bkk("2026-03-20T08:00:00") }), ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "INVALID_DATE_RANGE" });
  });

  it("keeps organisation events for organisation-wide managers", async () => {
    await expect(createEvent(meeting(), ...(await as(world.head.userId)))).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await expect(
      createEvent(departmentMeeting(world.departmentA), ...(await as(world.head.userId))),
    ).resolves.toBeTypeOf("string");
    await expect(
      createEvent(departmentMeeting(world.departmentB), ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
  });

  it("refuses people without the manage permission", async () => {
    await expect(
      createEvent(departmentMeeting(world.departmentA), ...(await as(world.staff.userId))),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("hides another department's events as if they did not exist", async () => {
    const id = await createEvent(departmentMeeting(world.departmentA), ...(await as(world.admin)));
    const [, insider] = await as(world.staff.userId);
    const [, outsider] = await as(world.outsider.userId);

    await expect(getEvent(id, insider)).resolves.toMatchObject({ id, canManage: false });
    await expect(getEvent(id, outsider)).rejects.toMatchObject({ httpStatus: 404 });
    // Present for the insider, so the absence below means something.
    expect((await march(world.staff.userId)).map((item) => item.key)).toContain(id);
    expect((await march(world.outsider.userId)).map((item) => item.key)).not.toContain(id);
  });

  it("shows a parent department's event to the people of its sub-unit", async () => {
    await prisma.department.update({
      where: { id: world.departmentB },
      data: { parentId: world.departmentA },
    });
    const id = await createEvent(departmentMeeting(world.departmentA), ...(await as(world.admin)));
    const [, member] = await as(world.outsider.userId);

    await expect(getEvent(id, member)).resolves.toMatchObject({ id });
  });

  it("edits and cancels, and then refuses further changes", async () => {
    const id = await createEvent(meeting(), ...(await as(world.admin)));
    await updateEvent(id, meeting({ title: "ประชุมย้ายห้อง" }), ...(await as(world.admin)));
    await expect(cancelEvent(id, "  ", ...(await as(world.admin)))).rejects.toMatchObject({
      code: "REASON_REQUIRED",
    });
    await cancelEvent(id, "เลื่อนประชุม", ...(await as(world.admin)));

    await expect(updateEvent(id, meeting(), ...(await as(world.admin)))).rejects.toMatchObject({
      code: "EVENT_CANCELLED",
    });
    expect((await march(world.admin)).map((item) => item.key)).not.toContain(id);
  });

  it("cannot move an event into a unit outside the editor's authority", async () => {
    const id = await createEvent(departmentMeeting(world.departmentA), ...(await as(world.admin)));

    await expect(
      updateEvent(id, departmentMeeting(world.departmentB), ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
  });
});

describe("duty roster", () => {
  const shift = (personnelId: string, start: string, end: string) => ({
    personnelId,
    type: "AFTER_HOURS" as const,
    startsAt: bkk(start),
    endsAt: bkk(end),
  });
  const evening = (personnelId: string) =>
    shift(personnelId, "2026-03-20T16:30:00", "2026-03-20T20:30:00");

  const roster = async (userId: string, input: ReturnType<typeof shift>) =>
    createDuty(input, ...(await as(userId)), NOW);

  it("records the person's department at the time of rostering", async () => {
    const id = await roster(world.admin, evening(world.staff.personnelId));

    await expect(prisma.dutySchedule.findUniqueOrThrow({ where: { id } })).resolves.toMatchObject({
      departmentId: world.departmentA,
      status: "SCHEDULED",
    });
  });

  it("refuses an overlap for the same person, even when requests race", async () => {
    const results = await Promise.allSettled(
      [0, 1, 2].map(() => roster(world.admin, evening(world.staff.personnelId))),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toMatchObject({ code: "DUTY_OVERLAP" });
      }
    }
  });

  it.each([
    ["2026-03-20T20:30:00", "2026-03-20T16:30:00", "INVALID_DATE_RANGE"],
    ["2026-03-20T08:00:00", "2026-03-21T09:00:00", "DUTY_TOO_LONG"],
    ["2026-03-14T08:00:00", "2026-03-14T16:00:00", "DUTY_IN_PAST"],
  ])("rejects %s to %s with %s", async (start, end, code) => {
    await expect(
      roster(world.admin, shift(world.staff.personnelId, start, end)),
    ).rejects.toMatchObject({ code });
  });

  it("limits a team leader to current members of the teams they lead", async () => {
    await expect(roster(world.leader.userId, evening(world.staff.personnelId))).resolves.toBeTypeOf(
      "string",
    );
    await expect(
      roster(world.leader.userId, evening(world.outsider.personnelId)),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
  });

  it("limits a department head to their own units", async () => {
    await expect(
      roster(world.head.userId, evening(world.outsider.personnelId)),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
  });

  it("only rosters active personnel with a department", async () => {
    await prisma.personnel.update({
      where: { id: world.staff.personnelId },
      data: { status: "INACTIVE" },
    });

    await expect(roster(world.admin, evening(world.staff.personnelId))).rejects.toMatchObject({
      code: "PERSONNEL_NOT_ACTIVE",
    });
  });

  it("cancels an upcoming duty but never rewrites a finished one", async () => {
    const id = await roster(world.admin, evening(world.staff.personnelId));

    await expect(
      cancelDuty(id, "สลับเวร", ...(await as(world.admin)), bkk("2026-03-21T00:00:00")),
    ).rejects.toMatchObject({ code: "DUTY_FINISHED" });
    await cancelDuty(id, "สลับเวร", ...(await as(world.admin)), NOW);
    await expect(cancelDuty(id, "ซ้ำ", ...(await as(world.admin)), NOW)).rejects.toMatchObject({
      code: "DUTY_CANCELLED",
    });
  });

  it("lists a month of the roster to anyone who may open the calendar", async () => {
    await roster(world.admin, evening(world.staff.personnelId));
    await roster(
      world.admin,
      shift(world.outsider.personnelId, "2026-04-01T00:00:00", "2026-04-01T08:00:00"),
    );
    const [, context] = await as(world.colleague.userId);

    const rows = await listDuties({ month: "2026-03" }, context, NOW);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ personnelId: world.staff.personnelId, canCancel: false });
  });

  it("keeps the roster from people without calendar access", async () => {
    const [, context] = await as(world.requester.userId);

    await expect(listDuties({ month: "2026-03" }, context, NOW)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("central calendar", () => {
  it("merges events, duties, maintenance, task due dates and milestones", async () => {
    await createEvent(meeting(), ...(await as(world.admin)));
    await createDuty(
      {
        personnelId: world.staff.personnelId,
        type: "ON_CALL",
        startsAt: bkk("2026-03-31T22:00:00"),
        endsAt: bkk("2026-04-01T06:00:00"),
      },
      ...(await as(world.admin)),
      NOW,
    );
    await prisma.maintenanceSchedule.create({
      data: {
        scheduleNo: "PM-2569-000001",
        title: "ตรวจเครื่องแม่ข่าย",
        assetId: world.asset,
        intervalValue: 2,
        intervalUnit: "WEEK",
        firstDueDate: day("2026-03-02"),
        createdById: world.admin,
      },
    });
    await seedTask(world, { due: "2026-03-25" });
    await seedTask(world, { due: "2026-04-02" });
    await prisma.projectMilestone.create({
      data: { projectId: world.project, name: "ส่งมอบงวด 1", dueDate: day("2026-03-01") },
    });

    const items = await march(world.admin);
    const counts = Object.fromEntries(
      ["EVENT", "DUTY", "MAINTENANCE", "TASK", "MILESTONE"].map((type) => [
        type,
        items.filter((item) => item.type === type).length,
      ]),
    );

    expect(counts).toEqual({ EVENT: 1, DUTY: 1, MAINTENANCE: 3, TASK: 1, MILESTONE: 1 });
    expect(items.find((item) => item.type === "DUTY")).toMatchObject({
      startDay: "2026-03-31",
      endDay: "2026-04-01",
    });
    expect(items.map((item) => item.startDay)).toEqual(
      [...items.map((item) => item.startDay)].sort(),
    );
  });

  it("shows each source only as far as the module allows", async () => {
    await seedTask(world, { due: "2026-03-25", departmentId: world.departmentB });
    await createDuty(
      {
        personnelId: world.staff.personnelId,
        type: "ON_CALL",
        startsAt: bkk("2026-03-20T22:00:00"),
        endsAt: bkk("2026-03-21T06:00:00"),
      },
      ...(await as(world.admin)),
      NOW,
    );

    const items = await march(world.colleague.userId);

    expect(items.filter((item) => item.type === "TASK")).toHaveLength(0);
    expect(items.filter((item) => item.type === "DUTY")).toHaveLength(1);
  });

  it("filters by source type", async () => {
    await createEvent(meeting(), ...(await as(world.admin)));
    await seedTask(world, { due: "2026-03-25" });

    const items = await march(world.admin, { types: ["TASK"] });

    expect(items.map((item) => item.type)).toEqual(["TASK"]);
  });

  it("is closed to people without calendar access", async () => {
    await expect(march(world.requester.userId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
