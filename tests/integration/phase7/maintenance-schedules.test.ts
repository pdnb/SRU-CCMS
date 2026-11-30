import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  createSchedule,
  getScheduleDetail,
  listOccurrences,
  listSchedules,
  recordOccurrence,
  skipOccurrence,
  updateSchedule,
  type ScheduleInput,
} from "@/modules/calendar/maintenance-schedule-service";
import { seedIdentityData } from "../helpers/seed";
import {
  as,
  createPhase7World,
  day,
  makeCustomUser,
  makeUser,
  NOW,
  resetDatabaseRows,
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

const monthly = (over: Partial<ScheduleInput> = {}): ScheduleInput => ({
  title: "ตรวจเครื่องแม่ข่ายรายเดือน",
  assetId: world.asset,
  intervalValue: 1,
  intervalUnit: "MONTH",
  firstDueDate: day("2026-03-20"),
  ...over,
});

const create = async (over: Partial<ScheduleInput> = {}, userId = world.admin) =>
  createSchedule(monthly(over), ...(await as(userId)), NOW);

/** A day after the first due date, for recording late or overdue work. */
const LATER = new Date("2026-04-25T05:00:00.000Z");

const done = (dueDate: string, completedOn: string) => ({
  dueDate: day(dueDate),
  completedOn: day(completedOn),
  result: "ทำความสะอาดและตรวจสอบแล้ว",
});

describe("maintenance schedules", () => {
  it("numbers schedules uniquely when created at the same time", async () => {
    const ids = await Promise.all([0, 1, 2, 3].map(() => create()));
    const rows = await prisma.maintenanceSchedule.findMany({ where: { id: { in: ids } } });

    expect(new Set(rows.map((row) => row.scheduleNo)).size).toBe(4);
    expect(rows[0]!.scheduleNo).toMatch(/^PM-2569-\d{6}$/);
  });

  it.each([
    [{ firstDueDate: day("2026-03-14") }, "FIRST_DUE_IN_PAST"],
    [{ assetId: undefined }, "TARGET_REQUIRED"],
    [{ intervalValue: 0 }, "INVALID_INTERVAL"],
    [{ endDate: day("2026-03-19") }, "INVALID_DATE_RANGE"],
  ])("rejects %o with %s", async (over, code) => {
    await expect(create(over)).rejects.toMatchObject({ code });
  });

  it("rejects two targets", async () => {
    await expect(create({ systemId: world.system })).rejects.toMatchObject({
      code: "TARGET_REQUIRED",
    });
  });

  it("does not schedule a disposed asset or a retired system", async () => {
    await prisma.asset.update({ where: { id: world.asset }, data: { status: "RETIRED" } });
    await expect(create()).rejects.toMatchObject({ code: "TARGET_UNAVAILABLE" });

    await prisma.infrastructureSystem.update({
      where: { id: world.system },
      data: { status: "RETIRED" },
    });
    await expect(create({ assetId: undefined, systemId: world.system })).rejects.toMatchObject({
      code: "TARGET_UNAVAILABLE",
    });
  });

  it("needs authority over the target's department", async () => {
    await expect(create({}, world.head.userId)).resolves.toBeTypeOf("string");
    await expect(
      create({ assetId: undefined, systemId: world.system }, world.head.userId),
    ).rejects.toMatchObject({ httpStatus: expect.any(Number) });
    await expect(create({}, world.staff.userId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("lets only the assignee see a schedule outside their scope", async () => {
    const id = await create({ assigneePersonnelId: world.staff.personnelId });
    const [, assignee] = await as(world.staff.userId);
    const [, other] = await as(world.colleague.userId);

    await expect(getScheduleDetail(id, assignee, TODAY)).resolves.toMatchObject({
      id,
      canManage: false,
      canPerform: true,
    });
    await expect(getScheduleDetail(id, other, TODAY)).rejects.toMatchObject({ httpStatus: 404 });
    await expect(listSchedules({ page: 1, pageSize: 20 }, other, TODAY)).resolves.toMatchObject({
      total: 0,
    });
  });

  it("paginates and filters the register", async () => {
    await create({ title: "สำรองข้อมูล" });
    await create({ title: "ล้างฝุ่น" });
    const [, context] = await as(world.admin);

    await expect(
      listSchedules({ page: 1, pageSize: 5, q: "สำรองข้อมูล" }, context, TODAY),
    ).resolves.toMatchObject({ total: 1, rows: [{ title: "สำรองข้อมูล" }] });
  });
});

describe("register sorting", () => {
  it("sorts by the chosen column in the database", async () => {
    await create({ title: "ข แผน", firstDueDate: day("2026-03-20") });
    await create({ title: "ก แผน", firstDueDate: day("2026-04-20") });
    const [, context] = await as(world.admin);
    const titles = async (sort: "title" | "firstDueDate", order: "asc" | "desc") =>
      (await listSchedules({ page: 1, pageSize: 20, sort, order }, context, TODAY)).rows.map(
        (row) => row.title,
      );

    await expect(titles("title", "asc")).resolves.toEqual(["ก แผน", "ข แผน"]);
    await expect(titles("firstDueDate", "asc")).resolves.toEqual(["ข แผน", "ก แผน"]);
    await expect(titles("firstDueDate", "desc")).resolves.toEqual(["ก แผน", "ข แผน"]);
  });
});

describe("occurrences", () => {
  const record = async (
    id: string,
    input: ReturnType<typeof done>,
    userId = world.admin,
    now = LATER,
  ) => recordOccurrence(id, input, ...(await as(userId)), now);

  it("writes the work into the asset's maintenance history", async () => {
    const id = await create({ assigneePersonnelId: world.staff.personnelId });

    await record(id, done("2026-03-20", "2026-03-19"), world.staff.userId);

    const [row] = await prisma.maintenanceScheduleRecord.findMany({ where: { scheduleId: id } });
    await expect(
      prisma.assetMaintenance.findUniqueOrThrow({ where: { id: row!.assetMaintenanceId! } }),
    ).resolves.toMatchObject({
      assetId: world.asset,
      type: "PREVENTIVE",
      status: "COMPLETED",
      completedOn: day("2026-03-19"),
      outOfService: false,
    });
    await expect(
      prisma.asset.findUniqueOrThrow({ where: { id: world.asset } }),
    ).resolves.toMatchObject({ status: "IN_USE" });
  });

  it("writes into the system's history for a system schedule", async () => {
    const id = await create({ assetId: undefined, systemId: world.system });

    await record(id, done("2026-03-20", "2026-03-20"));

    await expect(
      prisma.infrastructureMaintenance.count({
        where: { systemId: world.system, type: "PREVENTIVE", status: "COMPLETED" },
      }),
    ).resolves.toBe(1);
  });

  it("closes each due date once, even when requests race", async () => {
    const id = await create();
    const [actor, context] = await as(world.admin);

    const results = await Promise.allSettled(
      [0, 1, 2].map(() =>
        recordOccurrence(id, done("2026-03-20", "2026-03-20"), actor, context, LATER),
      ),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    await expect(prisma.assetMaintenance.count()).resolves.toBe(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toMatchObject({ code: "OCCURRENCE_ALREADY_RECORDED" });
      }
    }
  });

  it.each([
    [done("2026-03-21", "2026-03-21"), "NOT_AN_OCCURRENCE"],
    [done("2026-06-20", "2026-04-25"), "OCCURRENCE_TOO_EARLY"],
    [done("2026-03-20", "2026-04-26"), "DATE_IN_FUTURE"],
    [{ ...done("2026-03-20", "2026-03-20"), result: " " }, "RESULT_REQUIRED"],
  ])("rejects %o with %s", async (input, code) => {
    await expect(record(await create(), input)).rejects.toMatchObject({ code });
  });

  it("keeps the perform permission to the assignee", async () => {
    const id = await create({ assigneePersonnelId: world.staff.personnelId });

    await expect(
      record(id, done("2026-03-20", "2026-03-20"), world.colleague.userId),
    ).rejects.toMatchObject({ httpStatus: 404 });
    await expect(
      record(id, done("2026-03-20", "2026-03-20"), world.auditor.userId),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not let a viewer with the perform permission record another person's work", async () => {
    const id = await create({ assigneePersonnelId: world.staff.personnelId });
    const viewer = await makeCustomUser(
      "PM_VIEW_PERFORM",
      ["maintenance.schedules.read", "maintenance.schedules.perform"],
      "DEPARTMENT",
      world.departmentA,
    );
    const [, context] = await as(viewer.userId);

    // The schedule is visible, so the refusal is about authority, not visibility.
    await expect(getScheduleDetail(id, context, TODAY)).resolves.toMatchObject({
      canPerform: false,
    });
    await expect(record(id, done("2026-03-20", "2026-03-20"), viewer.userId)).rejects.toMatchObject(
      { httpStatus: 403 },
    );
    await expect(prisma.maintenanceScheduleRecord.count()).resolves.toBe(0);
  });

  it("does not let a manager of another unit skip a schedule they can only read", async () => {
    const id = await create();
    await makeCustomUser("PM_READ_ALL", ["maintenance.schedules.read"], "ALL", world.departmentB);
    await makeCustomUser(
      "PM_MANAGE_UNIT",
      ["maintenance.schedules.manage"],
      "DEPARTMENT",
      world.departmentB,
    );
    const outsider = await makeUser(
      [
        ["PM_READ_ALL", "ALL"],
        ["PM_MANAGE_UNIT", "DEPARTMENT"],
      ],
      { departmentId: world.departmentB },
    );

    await expect(
      skipOccurrence(
        id,
        { dueDate: day("2026-03-20"), reason: "ข้ามรอบ" },
        ...(await as(outsider.userId)),
        LATER,
      ),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
    await expect(prisma.maintenanceScheduleRecord.count()).resolves.toBe(0);
  });

  it("lets only a manager skip, and only with a reason", async () => {
    const id = await create({ assigneePersonnelId: world.staff.personnelId });
    const skip = async (userId: string, reason: string) =>
      skipOccurrence(id, { dueDate: day("2026-03-20"), reason }, ...(await as(userId)), LATER);

    await expect(skip(world.staff.userId, "ไม่ว่าง")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(skip(world.admin, "")).rejects.toMatchObject({ code: "REASON_REQUIRED" });
    await skip(world.admin, "เครื่องถูกส่งซ่อม");
    await expect(prisma.assetMaintenance.count()).resolves.toBe(0);
  });

  it("reports each due date with its state", async () => {
    const id = await create();
    await record(id, done("2026-03-20", "2026-03-22"));
    const [, context] = await as(world.admin);

    const rows = await listOccurrences(
      { from: day("2026-03-01"), to: day("2026-06-30") },
      context,
      day("2026-05-01"),
    );

    expect(rows.map((row) => [row.dueDate.toISOString().slice(0, 10), row.state])).toEqual([
      ["2026-03-20", "COMPLETED_LATE"],
      ["2026-04-20", "OVERDUE"],
      ["2026-05-20", "DUE"],
      ["2026-06-20", "UPCOMING"],
    ]);
  });

  it("does not let ending a schedule erase work already overdue", async () => {
    const id = await create();
    const end = async (endDate: string) =>
      updateSchedule(
        id,
        { title: "ตรวจเครื่อง", endDate: day(endDate) },
        ...(await as(world.admin)),
        LATER,
      );

    await expect(end("2026-04-19")).rejects.toMatchObject({ code: "END_TOO_EARLY" });
    await record(id, done("2026-05-20", "2026-04-25"));
    await expect(end("2026-05-19")).rejects.toMatchObject({ code: "END_BEFORE_RECORD" });
    await expect(end("2026-05-20")).resolves.toBeUndefined();
  });

  it("clears the end date when it is left empty", async () => {
    const id = await create({ endDate: day("2026-05-31") });

    await updateSchedule(id, { title: "ตรวจเครื่อง" }, ...(await as(world.admin)), LATER);

    await expect(
      prisma.maintenanceSchedule.findUniqueOrThrow({ where: { id } }),
    ).resolves.toMatchObject({ endDate: null });
  });
});
