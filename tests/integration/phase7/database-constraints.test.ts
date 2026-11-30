/**
 * The last line of defence: these statements bypass every service check and must
 * still be refused by PostgreSQL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { seedIdentityData } from "../helpers/seed";
import {
  bkk,
  createPhase7World,
  day,
  resetDatabaseRows,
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

describe("calendar events", () => {
  const event = (over: Record<string, unknown> = {}) =>
    prisma.calendarEvent.create({
      data: {
        title: "ประชุม",
        category: "MEETING",
        visibility: "ORGANIZATION",
        startsAt: bkk("2026-03-20T09:00:00"),
        endsAt: bkk("2026-03-20T10:00:00"),
        createdById: world.admin,
        ...over,
      },
    });

  it("refuses an event that ends before it starts", async () => {
    await expect(event({ endsAt: bkk("2026-03-20T09:00:00") })).rejects.toThrow();
  });

  it("ties a department to department visibility only", async () => {
    await expect(event({ visibility: "DEPARTMENT" })).rejects.toThrow();
    await expect(event({ departmentId: world.departmentA })).rejects.toThrow();
    await expect(
      event({ visibility: "DEPARTMENT", departmentId: world.departmentA }),
    ).resolves.toBeDefined();
  });

  it("requires a reason to cancel and freezes a cancelled event", async () => {
    const row = await event();
    const update = (data: Record<string, unknown>) =>
      prisma.calendarEvent.update({ where: { id: row.id }, data });

    await expect(update({ status: "CANCELLED" })).rejects.toThrow();
    await update({ status: "CANCELLED", cancelReason: "เลื่อน" });
    await expect(update({ title: "แก้ภายหลัง" })).rejects.toThrow(/immutable/);
    await expect(prisma.calendarEvent.delete({ where: { id: row.id } })).rejects.toThrow(
      /immutable/,
    );
  });
});

describe("duty schedules", () => {
  const duty = (start: string, end: string, over: Record<string, unknown> = {}) =>
    prisma.dutySchedule.create({
      data: {
        personnelId: world.staff.personnelId,
        departmentId: world.departmentA,
        type: "AFTER_HOURS",
        startsAt: bkk(start),
        endsAt: bkk(end),
        createdById: world.admin,
        ...over,
      },
    });

  it("refuses overlapping duties of one person but allows back to back ones", async () => {
    await duty("2026-03-20T16:00:00", "2026-03-20T20:00:00");

    await expect(duty("2026-03-20T19:00:00", "2026-03-20T22:00:00")).rejects.toThrow();
    await expect(duty("2026-03-20T20:00:00", "2026-03-20T22:00:00")).resolves.toBeDefined();
    await expect(
      duty("2026-03-20T17:00:00", "2026-03-20T18:00:00", {
        personnelId: world.colleague.personnelId,
      }),
    ).resolves.toBeDefined();
  });

  it("frees the slot when a duty is cancelled", async () => {
    const first = await duty("2026-03-20T16:00:00", "2026-03-20T20:00:00");
    await prisma.dutySchedule.update({
      where: { id: first.id },
      data: { status: "CANCELLED", cancelReason: "สลับเวร" },
    });

    await expect(duty("2026-03-20T16:00:00", "2026-03-20T20:00:00")).resolves.toBeDefined();
    await expect(prisma.dutySchedule.delete({ where: { id: first.id } })).rejects.toThrow(
      /immutable/,
    );
  });

  it("refuses a duty longer than a day", async () => {
    await expect(duty("2026-03-20T08:00:00", "2026-03-21T08:01:00")).rejects.toThrow();
  });
});

describe("preventive maintenance", () => {
  const schedule = (over: Record<string, unknown> = {}) =>
    prisma.maintenanceSchedule.create({
      data: {
        scheduleNo: `PM-${Math.random().toString(36).slice(2, 10)}`,
        title: "ตรวจเครื่องรายเดือน",
        assetId: world.asset,
        intervalValue: 1,
        intervalUnit: "MONTH",
        firstDueDate: day("2026-01-10"),
        createdById: world.admin,
        ...over,
      },
    });
  const skipped = (scheduleId: string, due = "2026-01-10") =>
    prisma.maintenanceScheduleRecord.create({
      data: {
        scheduleId,
        dueDate: day(due),
        status: "SKIPPED",
        result: "เครื่องถูกยืม",
        recordedById: world.admin,
      },
    });

  it("targets exactly one asset or system with a positive interval", async () => {
    await expect(schedule({ systemId: world.system })).rejects.toThrow();
    await expect(schedule({ assetId: null })).rejects.toThrow();
    await expect(schedule({ intervalValue: 0 })).rejects.toThrow();
  });

  it("closes an occurrence only once and never rewrites it", async () => {
    const row = await schedule();
    const record = await skipped(row.id);

    await expect(skipped(row.id)).rejects.toThrow();
    await expect(
      prisma.maintenanceScheduleRecord.update({
        where: { id: record.id },
        data: { result: "แก้" },
      }),
    ).rejects.toThrow(/append-only/);
    await expect(
      prisma.maintenanceScheduleRecord.delete({ where: { id: record.id } }),
    ).rejects.toThrow(/append-only/);
  });

  it("requires a completed occurrence to point at its maintenance record", async () => {
    const row = await schedule();

    await expect(
      prisma.maintenanceScheduleRecord.create({
        data: {
          scheduleId: row.id,
          dueDate: day("2026-01-10"),
          status: "COMPLETED",
          completedOn: day("2026-01-10"),
          result: "เรียบร้อย",
          recordedById: world.admin,
        },
      }),
    ).rejects.toThrow();
  });

  it("locks the recurrence once something has been recorded", async () => {
    const row = await schedule();
    const update = (data: Record<string, unknown>) =>
      prisma.maintenanceSchedule.update({ where: { id: row.id }, data });
    await update({ intervalValue: 2 });
    await skipped(row.id);

    await expect(update({ intervalValue: 3 })).rejects.toThrow(/recurrence/);
    await expect(update({ firstDueDate: day("2026-02-10") })).rejects.toThrow(/recurrence/);
    await expect(update({ assetId: null, systemId: world.system })).rejects.toThrow(/recurrence/);
    await expect(update({ title: "ชื่อใหม่" })).resolves.toBeDefined();
  });

  it("never deletes a schedule", async () => {
    const row = await schedule();
    await expect(prisma.maintenanceSchedule.delete({ where: { id: row.id } })).rejects.toThrow();
  });
});

describe("KPI records", () => {
  const target = (over: Record<string, unknown> = {}) =>
    prisma.kpiTarget.create({
      data: {
        definitionId: world.manualKpi,
        periodId: world.kpiPeriod,
        targetValue: "95.00",
        createdById: world.admin,
        ...over,
      },
    });
  const confirmed = async () => {
    const row = await target();
    return prisma.kpiReport.create({
      data: {
        targetId: row.id,
        actualValue: "96.00",
        status: "CONFIRMED",
        recordedById: world.admin,
        confirmedById: world.admin,
        confirmedAt: new Date(),
      },
    });
  };

  it("keeps one organisation target and one per department", async () => {
    await target();

    await expect(target()).rejects.toThrow();
    await target({ departmentId: world.departmentA });
    await expect(target({ departmentId: world.departmentA })).rejects.toThrow();
  });

  it("requires who and when on a confirmed result", async () => {
    const row = await target();

    await expect(
      prisma.kpiReport.create({
        data: {
          targetId: row.id,
          actualValue: "1.00",
          status: "CONFIRMED",
          recordedById: world.admin,
        },
      }),
    ).rejects.toThrow();
  });

  it("freezes a confirmed value until it is reopened", async () => {
    const report = await confirmed();
    const update = (data: Record<string, unknown>) =>
      prisma.kpiReport.update({ where: { id: report.id }, data });

    await expect(update({ actualValue: "100.00" })).rejects.toThrow(/frozen/);
    await expect(
      update({ status: "DRAFT", confirmedById: null, confirmedAt: null, actualValue: "100.00" }),
    ).rejects.toThrow(/frozen/);
    await expect(prisma.kpiReport.delete({ where: { id: report.id } })).rejects.toThrow(/frozen/);

    await update({ status: "DRAFT", confirmedById: null, confirmedAt: null });
    await expect(update({ actualValue: "100.00" })).resolves.toBeDefined();
  });

  it("freezes the target behind a confirmed result", async () => {
    const report = await confirmed();

    await expect(
      prisma.kpiTarget.update({ where: { id: report.targetId }, data: { targetValue: "1.00" } }),
    ).rejects.toThrow(/frozen/);
  });

  it("keeps the meaning of a KPI once it has targets", async () => {
    const update = (data: Record<string, unknown>) =>
      prisma.kpiDefinition.update({ where: { id: world.manualKpi }, data });
    await update({ direction: "LOWER_IS_BETTER" });
    await target();

    await expect(update({ direction: "HIGHER_IS_BETTER" })).rejects.toThrow(/targets/);
    await expect(update({ dataSource: "TASKS_COMPLETED" })).rejects.toThrow(/targets/);
    await expect(update({ name: "ชื่อใหม่" })).resolves.toBeDefined();
  });

  it("refuses a period that ends before it starts", async () => {
    await expect(
      prisma.kpiPeriod.update({
        where: { id: world.kpiPeriod },
        data: { endDate: day("2025-09-30") },
      }),
    ).rejects.toThrow();
  });
});
