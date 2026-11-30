/**
 * The central calendar (ADR-0009 §4): a view over real records, never a copy.
 * Each source keeps the visibility rules of its own module.
 */
import "server-only";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { departmentSubtree } from "@/modules/organization/subtree";
import { visibleEventWhere } from "@/modules/calendar/access";
import { memberDepartments } from "@/modules/calendar/event-service";
import { DUTY_TYPE_LABELS } from "@/modules/calendar/labels";
import { listOccurrences } from "@/modules/calendar/maintenance-schedule-service";
import { bangkokDay, monthWindow } from "@/modules/reporting/period";
import { can, visibleTaskWhere, type WorkContext } from "@/modules/work-management/access";
import { requireCan } from "@/modules/work-management/errors";
import { unitRecordWhere } from "@/modules/work-management/planning-shared";

export const CALENDAR_TYPES = ["EVENT", "DUTY", "MAINTENANCE", "TASK", "MILESTONE"] as const;
export type CalendarItemType = (typeof CALENDAR_TYPES)[number];

export interface CalendarItem {
  type: CalendarItemType;
  key: string;
  title: string;
  /** `YYYY-MM-DD` in Asia/Bangkok, both inclusive. */
  startDay: string;
  endDay: string;
  /** `HH:mm–HH:mm`, or null for whole-day entries. */
  time: string | null;
  detail: string | null;
  href: string | null;
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

const clock = (instant: Date) =>
  new Date(instant.getTime() + 7 * 3_600_000).toISOString().slice(11, 16);

function timed(startsAt: Date, endsAt: Date, allDay = false) {
  return {
    startDay: isoDay(bangkokDay(startsAt)),
    // The end is exclusive: midnight belongs to the day before.
    endDay: isoDay(bangkokDay(new Date(endsAt.getTime() - 1))),
    time: allDay ? null : `${clock(startsAt)}–${clock(endsAt)}`,
  };
}

const onDay = (date: Date) => ({ startDay: isoDay(date), endDay: isoDay(date), time: null });

export async function getCalendarMonth(
  query: { month: string; departmentId?: string; types?: readonly CalendarItemType[] },
  context: WorkContext,
  today: Date = todayInBangkok(),
) {
  requireCan(context, "calendar.events.read");
  const { dates, instants } = monthWindow(query.month);
  const departmentIds = query.departmentId
    ? await departmentSubtree(query.departmentId)
    : undefined;
  const byDepartment = departmentIds ? { departmentId: { in: departmentIds } } : {};
  const wanted = new Set(query.types?.length ? query.types : CALENDAR_TYPES);
  const overlapping = { startsAt: { lt: instants.lt }, endsAt: { gt: instants.gte } };

  const events = async (): Promise<CalendarItem[]> => {
    const rows = await prisma.calendarEvent.findMany({
      where: {
        AND: [
          visibleEventWhere(context, await memberDepartments(context)),
          { status: "SCHEDULED", ...overlapping },
          // Organisation events concern every department.
          departmentIds
            ? { OR: [{ visibility: "ORGANIZATION" }, { departmentId: { in: departmentIds } }] }
            : {},
        ],
      },
    });
    return rows.map((row) => ({
      type: "EVENT",
      key: row.id,
      title: row.title,
      ...timed(row.startsAt, row.endsAt, row.allDay),
      detail: row.location,
      href: `/calendar/events/${row.id}`,
    }));
  };

  const duties = async (): Promise<CalendarItem[]> => {
    const rows = await prisma.dutySchedule.findMany({
      where: { status: "SCHEDULED", ...overlapping, ...byDepartment },
      include: { personnel: { select: { displayName: true } } },
    });
    return rows.map((row) => ({
      type: "DUTY",
      key: row.id,
      title: `${DUTY_TYPE_LABELS[row.type]}: ${row.personnel.displayName}`,
      ...timed(row.startsAt, row.endsAt),
      detail: row.location,
      href: `/calendar/duties?month=${query.month}`,
    }));
  };

  const maintenance = async (): Promise<CalendarItem[]> => {
    if (!can(context, "maintenance.schedules.read")) return [];
    const rows = await listOccurrences(
      { from: dates.gte, to: dates.lte, departmentIds },
      context,
      today,
    );
    return rows.map((row) => ({
      type: "MAINTENANCE",
      key: `${row.scheduleId}:${isoDay(row.dueDate)}`,
      title: row.title,
      ...onDay(row.dueDate),
      detail: row.targetName,
      href: `/maintenance/schedules/${row.scheduleId}`,
    }));
  };

  const tasks = async (): Promise<CalendarItem[]> => {
    if (!can(context, "work.tasks.read")) return [];
    const rows = await prisma.task.findMany({
      where: {
        AND: [
          visibleTaskWhere(context),
          { dueDate: dates, status: { notIn: ["DRAFT", "CANCELLED"] }, ...byDepartment },
        ],
      },
      select: { id: true, taskNo: true, title: true, dueDate: true },
    });
    return rows.map((row) => ({
      type: "TASK",
      key: row.id,
      title: row.title,
      ...onDay(row.dueDate!),
      detail: `กำหนดส่ง ${row.taskNo}`,
      href: `/work/tasks/${row.id}`,
    }));
  };

  const milestones = async (): Promise<CalendarItem[]> => {
    if (!can(context, "work.projects.read")) return [];
    const rows = await prisma.projectMilestone.findMany({
      where: {
        dueDate: dates,
        project: {
          AND: [
            unitRecordWhere(context, "work.projects.read"),
            { status: { not: "CANCELLED" }, ...byDepartment },
          ],
        },
      },
      include: { project: { select: { id: true, name: true } } },
    });
    return rows.map((row) => ({
      type: "MILESTONE",
      key: row.id,
      title: row.name,
      ...onDay(row.dueDate),
      detail: row.project.name,
      href: `/work/projects/${row.project.id}`,
    }));
  };

  const sources: Record<CalendarItemType, () => Promise<CalendarItem[]>> = {
    EVENT: events,
    DUTY: duties,
    MAINTENANCE: maintenance,
    TASK: tasks,
    MILESTONE: milestones,
  };
  const found = await Promise.all(
    CALENDAR_TYPES.filter((type) => wanted.has(type)).map((type) => sources[type]()),
  );
  const items = found
    .flat()
    .sort(
      (a, b) =>
        a.startDay.localeCompare(b.startDay) ||
        (a.time ?? "").localeCompare(b.time ?? "") ||
        a.title.localeCompare(b.title, "th") ||
        a.key.localeCompare(b.key),
    );

  return { month: query.month, firstDay: dates.gte, lastDay: dates.lte, items };
}
