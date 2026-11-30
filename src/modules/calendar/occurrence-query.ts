/**
 * Due dates of preventive maintenance in a window, joined with what was
 * recorded. No authorization here: callers pass the filter that applies.
 */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { occurrenceState, occurrencesBetween } from "@/modules/calendar/recurrence";

export const scheduleInclude = {
  asset: {
    select: {
      id: true,
      assetCode: true,
      name: true,
      status: true,
      departmentId: true,
      department: { select: { name: true } },
    },
  },
  system: {
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      departmentId: true,
      department: { select: { name: true } },
    },
  },
  assignee: { select: { displayName: true } },
} satisfies Prisma.MaintenanceScheduleInclude;

export type ScheduleWithTarget = Prisma.MaintenanceScheduleGetPayload<{
  include: typeof scheduleInclude;
}>;

/**
 * `scheduleInclude` for use inside a transaction. Prisma loads sibling relations
 * in parallel, which a transaction cannot do on its single connection.
 */
export async function loadScheduleInTransaction(
  tx: Prisma.TransactionClient,
  scheduleId: string,
): Promise<ScheduleWithTarget | null> {
  const schedule = await tx.maintenanceSchedule.findUnique({ where: { id: scheduleId } });
  if (!schedule) return null;

  const asset = schedule.assetId
    ? await tx.asset.findUnique({
        where: { id: schedule.assetId },
        select: scheduleInclude.asset.select,
      })
    : null;
  const system = schedule.systemId
    ? await tx.infrastructureSystem.findUnique({
        where: { id: schedule.systemId },
        select: scheduleInclude.system.select,
      })
    : null;
  const assignee = schedule.assigneePersonnelId
    ? await tx.personnel.findUnique({
        where: { id: schedule.assigneePersonnelId },
        select: scheduleInclude.assignee.select,
      })
    : null;

  return { ...schedule, asset, system, assignee };
}

/** The asset or system, whichever the schedule maintains. */
export function targetOf(schedule: ScheduleWithTarget) {
  const asset = schedule.asset;
  const target = asset ?? schedule.system!;

  return {
    departmentId: target.departmentId,
    departmentName: target.department.name,
    targetName: `${asset ? asset.assetCode : schedule.system!.code} ${target.name}`,
    href: asset ? `/assets/registry/${asset.id}` : `/infrastructure/systems/${schedule.system!.id}`,
    unavailable: asset ? ["LOST", "RETIRED"].includes(asset.status) : target.status === "RETIRED",
  };
}

export const shapeOf = (schedule: ScheduleWithTarget) => ({
  departmentId: targetOf(schedule).departmentId,
  assigneePersonnelId: schedule.assigneePersonnelId,
});

export async function collectOccurrences(
  where: Prisma.MaintenanceScheduleWhereInput,
  window: { from: Date; to: Date },
  today: Date,
) {
  const schedules = await prisma.maintenanceSchedule.findMany({
    where: {
      AND: [
        where,
        { firstDueDate: { lte: window.to } },
        { OR: [{ endDate: null }, { endDate: { gte: window.from } }] },
      ],
    },
    include: {
      ...scheduleInclude,
      records: { where: { dueDate: { gte: window.from, lte: window.to } } },
    },
    orderBy: { scheduleNo: "asc" },
  });

  const rows = schedules.flatMap((schedule) => {
    const recorded = new Map(schedule.records.map((row) => [row.dueDate.getTime(), row]));
    const target = targetOf(schedule);

    return occurrencesBetween(schedule, window.from, window.to).map((dueDate) => {
      const record = recorded.get(dueDate.getTime()) ?? null;
      return {
        scheduleId: schedule.id,
        scheduleNo: schedule.scheduleNo,
        title: schedule.title,
        targetName: target.targetName,
        departmentId: target.departmentId,
        departmentName: target.departmentName,
        assigneeName: schedule.assignee?.displayName ?? null,
        dueDate,
        state: occurrenceState(dueDate, record, today),
        completedOn: record?.completedOn ?? null,
      };
    });
  });

  // Stable: schedules are already ordered by number.
  return rows.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
}

export type Occurrence = Awaited<ReturnType<typeof collectOccurrences>>[number];
