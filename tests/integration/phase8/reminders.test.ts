/** Scheduled reminders: right people, right time, once (ADR-0010 §3). */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { purgeOldNotifications } from "@/modules/notification/cleanup";
import { scanReminders } from "@/modules/notification/reminders";
import { seedIdentityData } from "../helpers/seed";
import {
  bkk,
  createPhase7World,
  day,
  NOW,
  resetDatabaseRows,
  seedTask,
  seedTicket,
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

/** NOW is 15 March 2026, noon in Bangkok. */
const told = async (type: string) =>
  (
    await prisma.notification.findMany({
      where: { type: type as never },
      select: { userId: true, entityId: true },
    })
  ).map((row) => `${row.entityId}:${row.userId}`);

const task = (due: string, over: Record<string, unknown> = {}) =>
  seedTask(world, { due, assignee: world.staff.personnelId, ...over });

describe("task reminders", () => {
  it("announces work due within the lead time, and recent overdue work", async () => {
    const today = await task("2026-03-15");
    const soon = await task("2026-03-18");
    const late = await task("2026-03-14");
    await task("2026-03-19"); // beyond the 3-day lead
    await task("2026-01-01"); // overdue for more than 30 days
    await task("2026-03-14", { completed: "2026-03-14T10:00:00" });
    await task("2026-03-14", { status: "CANCELLED" });
    await task("2026-03-14", { status: "DRAFT" });

    await scanReminders(NOW);

    expect((await told("TASK_DUE_SOON")).sort()).toEqual(
      [today, soon].map((t) => `${t.id}:${world.staff.userId}`).sort(),
    );
    await expect(told("TASK_OVERDUE")).resolves.toEqual([`${late.id}:${world.staff.userId}`]);
  });

  it("creates each reminder once, even when scans overlap", async () => {
    await task("2026-03-16");

    await Promise.all([scanReminders(NOW), scanReminders(NOW)]);
    await scanReminders(new Date(NOW.getTime() + 3_600_000));

    await expect(prisma.notification.count()).resolves.toBe(1);
  });

  it("still reminds someone assigned after the first reminder", async () => {
    const row = await task("2026-03-16");
    await scanReminders(NOW);
    await prisma.taskAssignee.create({
      data: {
        taskId: row.id,
        personnelId: world.colleague.personnelId,
        assignedById: world.admin,
      },
    });

    await scanReminders(NOW);

    expect((await told("TASK_DUE_SOON")).sort()).toEqual(
      [world.staff.userId, world.colleague.userId].map((id) => `${row.id}:${id}`).sort(),
    );
  });

  it("reminds again when the due date moves", async () => {
    const row = await task("2026-03-16");
    await scanReminders(NOW);
    await prisma.task.update({ where: { id: row.id }, data: { dueDate: day("2026-03-17") } });

    await scanReminders(NOW);

    await expect(told("TASK_DUE_SOON")).resolves.toHaveLength(2);
  });
});

describe("SLA and maintenance reminders", () => {
  it("announces a missed resolution deadline to managers", async () => {
    const missed = await seedTicket(world, { due: "2026-03-14T12:00:00" });
    await seedTicket(world, { due: "2026-03-16T12:00:00" });
    await seedTicket(world, { due: "2026-03-14T12:00:00", resolved: "2026-03-14T11:00:00" });
    const paused = await seedTicket(world, { due: "2026-03-14T12:00:00" });
    await prisma.ticket.update({
      where: { id: paused.id },
      data: { status: "WAITING", waitingSince: bkk("2026-03-14T10:00:00") },
    });

    await scanReminders(NOW);

    const rows = await told("TICKET_SLA_BREACHED");
    expect(rows).toContain(`${missed.id}:${world.head.userId}`);
    expect(new Set(rows.map((value) => value.split(":")[0]))).toEqual(new Set([missed.id]));
  });

  it("announces maintenance to its assignee until it is recorded", async () => {
    const schedule = await prisma.maintenanceSchedule.create({
      data: {
        scheduleNo: "PM-2569-000001",
        title: "ตรวจเครื่องแม่ข่าย",
        assetId: world.asset,
        intervalValue: 1,
        intervalUnit: "MONTH",
        firstDueDate: day("2026-03-17"),
        assigneePersonnelId: world.staff.personnelId,
        createdById: world.admin,
      },
    });

    await scanReminders(NOW);
    await scanReminders(NOW);

    await expect(told("MAINTENANCE_DUE")).resolves.toEqual([
      `${schedule.id}:${world.staff.userId}`,
    ]);
  });
});

describe("retention", () => {
  it("removes old read notifications and keeps unread and unsent ones", async () => {
    const make = (createdAt: Date, readAt: Date | null) =>
      prisma.notification.create({
        data: {
          userId: world.staff.userId,
          type: "TASK_ASSIGNED",
          category: "TASK",
          title: "ก",
          body: "ข",
          linkPath: "/work/tasks",
          entityType: "task",
          entityId: crypto.randomUUID(),
          createdAt,
          readAt,
        },
      });
    const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
    await make(daysAgo(100), daysAgo(99));
    const unread = await make(daysAgo(100), null);
    const recent = await make(daysAgo(10), daysAgo(9));
    await make(daysAgo(400), null);
    const unsent = await make(daysAgo(100), daysAgo(99));
    await prisma.notificationDelivery.create({ data: { notificationId: unsent.id } });

    await expect(purgeOldNotifications(NOW)).resolves.toBe(2);

    const left = await prisma.notification.findMany({ select: { id: true } });
    expect(left.map((row) => row.id).sort()).toEqual([unread.id, recent.id, unsent.id].sort());
  });
});
