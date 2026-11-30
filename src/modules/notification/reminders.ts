/**
 * Time-based notifications (ADR-0010 §3). Safe to run at any frequency and on
 * several workers: each reminder has a unique key. Overdue work older than the
 * look-back is not announced, so switching this on does not mail old history.
 */
import "server-only";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { logger } from "@/lib/logger";
import { canManageSchedule } from "@/modules/calendar/access";
import { addDays } from "@/modules/calendar/recurrence";
import {
  collectOccurrences,
  scheduleInclude,
  shapeOf,
  targetOf,
} from "@/modules/calendar/occurrence-query";
import { canManageTicket } from "@/modules/helpdesk/access";
import { notify, type NotificationEvent } from "@/modules/notification/notify";
import { usersOfPersonnel, usersWho, type Directory } from "@/modules/notification/recipients";
import { getNotificationSettings } from "@/modules/notification/settings-service";
import { transaction, type Tx } from "@/modules/service-shared/records";
import { isOverdue } from "@/modules/work-management/task-lifecycle";

export const LOOK_BACK_DAYS = 30;
const DAY_MS = 86_400_000;

const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

interface Window {
  now: Date;
  today: Date;
  from: Date;
  to: Date;
}

/** One transaction per record: a bad record never blocks the others. */
async function announce(
  window: Window,
  build: (tx: Tx) => Promise<NotificationEvent>,
  about: { type: string; entityId: string },
): Promise<number> {
  try {
    return await transaction(async (tx) => notify(tx, await build(tx), window.now));
  } catch (error) {
    logger.error({ err: error, ...about }, "Reminder failed");
    return 0;
  }
}

const CHUNK = 5000;

/**
 * Reminders already sent for these records, read in batches so a scan that has
 * nothing to do stays cheap. Keys are `type|record|dedupe`, and the same with
 * the recipient added.
 */
async function announcedAmong(entityIds: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let start = 0; start < entityIds.length; start += CHUNK) {
    const rows = await prisma.notification.findMany({
      where: { entityId: { in: entityIds.slice(start, start + CHUNK) }, dedupeKey: { not: null } },
      select: { type: true, entityId: true, userId: true, dedupeKey: true },
    });
    for (const row of rows) {
      // type:record:recipient:value, and the value may itself contain colons.
      const dedupe = row.dedupeKey!.split(":").slice(3).join(":");
      found.add(`${row.type}|${row.entityId}|${dedupe}`);
      found.add(`${row.type}|${row.entityId}|${dedupe}|${row.userId}`);
    }
  }
  return found;
}

async function taskReminders(window: Window): Promise<number> {
  const tasks = await prisma.task.findMany({
    where: {
      dueDate: { gte: window.from, lte: window.to },
      status: { notIn: ["DRAFT", "CANCELLED", "COMPLETED"] },
      assignees: { some: { removedAt: null } },
    },
    include: { assignees: { where: { removedAt: null } } },
  });
  const announced = await announcedAmong(tasks.map((task) => task.id));
  const accounts = new Map(
    (
      await prisma.personnel.findMany({
        where: {
          status: "ACTIVE",
          userId: { not: null },
          taskAssignments: { some: { removedAt: null } },
        },
        select: { id: true, userId: true },
      })
    ).map((person) => [person.id, person.userId!]),
  );

  let created = 0;
  for (const task of tasks) {
    const overdue = isOverdue(task, window.today);
    const type = overdue ? "TASK_OVERDUE" : "TASK_DUE_SOON";
    const dedupe = isoDay(task.dueDate!);
    const recipients = task.assignees.flatMap((row) => accounts.get(row.personnelId) ?? []);
    // Per person, so someone assigned after the first reminder is still told.
    if (recipients.every((id) => announced.has(`${type}|${task.id}|${dedupe}|${id}`))) continue;

    created += await announce(
      window,
      async () => ({
        type,
        recipients,
        actorUserId: null,
        title: overdue ? "งานเกินกำหนด" : "งานใกล้ครบกำหนด",
        body: `${task.taskNo} ${task.title}`,
        linkPath: `/work/tasks/${task.id}`,
        entityType: "task",
        entityId: task.id,
        dedupe,
      }),
      { type, entityId: task.id },
    );
  }
  return created;
}

async function slaReminders(window: Window, directory: Directory): Promise<number> {
  // A waiting ticket has a paused clock, so it cannot be breaching now.
  const tickets = await prisma.ticket.findMany({
    where: {
      status: { in: ["NEW", "ASSIGNED", "IN_PROGRESS"] },
      resolutionDueAt: {
        lt: window.now,
        gte: new Date(window.now.getTime() - LOOK_BACK_DAYS * DAY_MS),
      },
    },
    include: { assignments: { where: { endedAt: null } } },
  });
  const announced = await announcedAmong(tickets.map((ticket) => ticket.id));

  let created = 0;
  for (const ticket of tickets) {
    const dedupe = ticket.resolutionDueAt!.toISOString();
    if (announced.has(`TICKET_SLA_BREACHED|${ticket.id}|${dedupe}`)) continue;

    created += await announce(
      window,
      async (tx) => ({
        type: "TICKET_SLA_BREACHED",
        recipients: [
          ...(await usersOfPersonnel(
            tx,
            ticket.assignments.map((row) => row.personnelId),
          )),
          ...(await usersWho(
            tx,
            "helpdesk.tickets.manage",
            (context) => canManageTicket(context, ticket),
            directory,
          )),
        ],
        actorUserId: null,
        title: "เรื่องแจ้งเกินกำหนดแก้ไข (SLA)",
        body: `${ticket.ticketNo} ${ticket.title}`,
        linkPath: `/helpdesk/tickets/${ticket.id}`,
        entityType: "ticket",
        entityId: ticket.id,
        dedupe,
      }),
      { type: "TICKET_SLA_BREACHED", entityId: ticket.id },
    );
  }
  return created;
}

async function maintenanceReminders(window: Window, directory: Directory): Promise<number> {
  const open = (
    await collectOccurrences({}, { from: window.from, to: window.to }, window.today)
  ).filter((row) => ["DUE", "UPCOMING", "OVERDUE"].includes(row.state));
  if (open.length === 0) return 0;

  const scheduleIds = [...new Set(open.map((row) => row.scheduleId))];
  const schedules = new Map(
    (
      await prisma.maintenanceSchedule.findMany({
        where: { id: { in: scheduleIds } },
        include: scheduleInclude,
      })
    ).map((schedule) => [schedule.id, schedule]),
  );
  const announced = await announcedAmong(scheduleIds);

  let created = 0;
  for (const occurrence of open) {
    const schedule = schedules.get(occurrence.scheduleId)!;
    const dedupe = isoDay(occurrence.dueDate);
    if (targetOf(schedule).unavailable) continue;
    if (announced.has(`MAINTENANCE_DUE|${schedule.id}|${dedupe}`)) continue;

    created += await announce(
      window,
      async (tx) => ({
        type: "MAINTENANCE_DUE",
        // The assignee does the work; without one, the unit's managers must act.
        recipients: schedule.assigneePersonnelId
          ? await usersOfPersonnel(tx, [schedule.assigneePersonnelId])
          : await usersWho(
              tx,
              "maintenance.schedules.manage",
              (context) => canManageSchedule(context, shapeOf(schedule)),
              directory,
            ),
        actorUserId: null,
        title: occurrence.state === "OVERDUE" ? "บำรุงรักษาเกินกำหนด" : "บำรุงรักษาใกล้ครบกำหนด",
        body: `${schedule.scheduleNo} ${schedule.title}`,
        linkPath: `/maintenance/schedules/${schedule.id}`,
        entityType: "maintenance_schedule",
        entityId: schedule.id,
        dedupe,
      }),
      { type: "MAINTENANCE_DUE", entityId: schedule.id },
    );
  }
  return created;
}

/** Returns how many notifications were created. */
export async function scanReminders(now: Date = new Date()): Promise<number> {
  const { dueSoonDays } = await getNotificationSettings();
  const today = todayInBangkok(now);
  const window = {
    now,
    today,
    from: addDays(today, -LOOK_BACK_DAYS),
    to: addDays(today, dueSoonDays),
  };

  // Authority is worked out once per scan, not once per record.
  const directory: Directory = new Map();
  const created =
    (await taskReminders(window)) +
    (await slaReminders(window, directory)) +
    (await maintenanceReminders(window, directory));
  if (created > 0) logger.info({ created }, "Reminders created");
  return created;
}
