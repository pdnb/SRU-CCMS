/** Preventive maintenance schedules and their occurrences (ADR-0009 §3). */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { MaintenanceInterval } from "@/generated/prisma/enums";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import type { ActorContext } from "@/modules/identity/user-service";
import { departmentSubtree } from "@/modules/organization/subtree";
import {
  canManageSchedule,
  canPerformSchedule,
  canViewSchedule,
  scheduleDepartmentWhere,
  visibleScheduleWhere,
} from "@/modules/calendar/access";
import {
  collectOccurrences,
  loadScheduleInTransaction,
  scheduleInclude,
  shapeOf,
  targetOf,
  type ScheduleWithTarget,
} from "@/modules/calendar/occurrence-query";
import {
  addDays,
  isOccurrence,
  occurrenceState,
  occurrencesBetween,
  PM_LEAD_DAYS,
} from "@/modules/calendar/recurrence";
import {
  auditRecord,
  changedFields,
  nextDocumentNumber,
  requireActivePersonnel,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import { pageResult, pageWindow } from "@/modules/service-shared/schemas";
import { can, type WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  denied,
  invalid,
  missing,
  outOfScope,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";
import { userName } from "@/modules/work-management/task-query-service";

const MANAGE = "maintenance.schedules.manage";
const READ = "maintenance.schedules.read";
const HISTORY_LIMIT = 50;

export interface ScheduleInput {
  title: string;
  description?: string;
  assetId?: string;
  systemId?: string;
  intervalValue: number;
  intervalUnit: MaintenanceInterval;
  firstDueDate: Date;
  endDate?: Date;
  assigneePersonnelId?: string;
}

export interface ScheduleChanges {
  title: string;
  description?: string;
  assigneePersonnelId?: string;
  /** Absent clears the end date. */
  endDate?: Date;
}

const scheduleNotFound = () => missing("SCHEDULE_NOT_FOUND", "ไม่พบแผนบำรุงรักษา");

const targetUnavailable = () => conflict("TARGET_UNAVAILABLE", "ทรัพย์สินหรือระบบนี้จำหน่ายหรือสูญหายแล้ว");

async function requireTarget(tx: Tx, input: ScheduleInput, context: WorkContext) {
  if (Boolean(input.assetId) === Boolean(input.systemId)) {
    throw invalid("TARGET_REQUIRED", "กรุณาเลือกทรัพย์สินหรือระบบอย่างใดอย่างหนึ่ง");
  }
  const target = input.assetId
    ? await tx.asset.findUnique({ where: { id: input.assetId } })
    : await tx.infrastructureSystem.findUnique({ where: { id: input.systemId } });
  if (!target) throw invalid("TARGET_NOT_FOUND", "ไม่พบทรัพย์สินหรือระบบที่เลือก");
  if (
    !canManageSchedule(context, { departmentId: target.departmentId, assigneePersonnelId: null })
  ) {
    throw outOfScope("ทรัพย์สินหรือระบบนี้อยู่นอกขอบเขตข้อมูลของคุณ");
  }
  if (["LOST", "RETIRED"].includes(target.status)) throw targetUnavailable();
}

export async function createSchedule(
  input: ScheduleInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, MANAGE);
  if (
    !Number.isInteger(input.intervalValue) ||
    input.intervalValue < 1 ||
    input.intervalValue > 365
  ) {
    throw invalid("INVALID_INTERVAL", "รอบต้องเป็นจำนวนเต็ม 1–365");
  }
  // A first date in the past would create work that was never planned.
  if (input.firstDueDate < todayInBangkok(now)) {
    throw invalid("FIRST_DUE_IN_PAST", "วันครบกำหนดแรกต้องไม่ก่อนวันนี้");
  }
  if (input.endDate && input.endDate < input.firstDueDate) {
    throw invalid("INVALID_DATE_RANGE", "วันสิ้นสุดต้องไม่ก่อนวันครบกำหนดแรก");
  }

  return transaction(async (tx) => {
    await requireTarget(tx, input, context);
    if (input.assigneePersonnelId) await requireActivePersonnel(tx, input.assigneePersonnelId);

    const schedule = await tx.maintenanceSchedule.create({
      data: {
        ...input,
        scheduleNo: await nextDocumentNumber(tx, "PM", now),
        createdById: actor.actorUserId,
        createdAt: now,
      },
    });
    await auditRecord(
      tx,
      actor,
      "maintenance.schedule.created",
      "maintenance_schedule",
      schedule.id,
      { scheduleNo: schedule.scheduleNo, title: schedule.title },
    );
    return schedule.id;
  });
}

/** Locks the schedule, so recording, skipping and ending it cannot race. */
async function withLockedSchedule<T>(
  scheduleId: string,
  context: WorkContext,
  run: (tx: Tx, schedule: ScheduleWithTarget) => Promise<T>,
): Promise<T> {
  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM maintenance_schedules WHERE id = ${scheduleId}::uuid FOR UPDATE`;
    const schedule = await loadScheduleInTransaction(tx, scheduleId);
    if (!schedule || !canViewSchedule(context, shapeOf(schedule))) throw scheduleNotFound();
    return run(tx, schedule);
  });
}

async function requireEndDate(
  tx: Tx,
  schedule: { id: string; endDate: Date | null },
  endDate: Date | undefined,
  today: Date,
) {
  if (!endDate || endDate.getTime() === schedule.endDate?.getTime()) return;
  // Moving the end further back would make overdue work disappear.
  if (endDate < addDays(today, -1)) {
    throw invalid("END_TOO_EARLY", "วันสิ้นสุดต้องไม่ก่อนเมื่อวาน เพื่อไม่ให้งานค้างหายไป");
  }
  const later = await tx.maintenanceScheduleRecord.findFirst({
    where: { scheduleId: schedule.id, dueDate: { gt: endDate } },
  });
  if (later) {
    throw invalid("END_BEFORE_RECORD", "มีรอบที่บันทึกผลแล้วหลังวันสิ้นสุดที่เลือก");
  }
}

export async function updateSchedule(
  scheduleId: string,
  input: ScheduleChanges,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, MANAGE);

  await withLockedSchedule(scheduleId, context, async (tx, schedule) => {
    if (!canManageSchedule(context, shapeOf(schedule))) {
      throw outOfScope("แผนนี้อยู่นอกขอบเขตข้อมูลของคุณ");
    }
    await requireEndDate(tx, schedule, input.endDate, todayInBangkok(now));
    if (input.assigneePersonnelId && input.assigneePersonnelId !== schedule.assigneePersonnelId) {
      await requireActivePersonnel(tx, input.assigneePersonnelId);
    }

    const data = {
      title: requireText(input.title, "TITLE_REQUIRED", "กรุณาระบุชื่อแผน"),
      description: input.description ?? null,
      assigneePersonnelId: input.assigneePersonnelId ?? null,
      endDate: input.endDate ?? null,
    };
    await tx.maintenanceSchedule.update({ where: { id: scheduleId }, data });
    await auditRecord(
      tx,
      actor,
      "maintenance.schedule.updated",
      "maintenance_schedule",
      scheduleId,
      changedFields(schedule, data),
    );
  });
}

/** The due date must belong to the series, be open, and be close enough. */
async function requireOpenOccurrence(
  tx: Tx,
  schedule: ScheduleWithTarget,
  dueDate: Date,
  today: Date,
) {
  if (!isOccurrence(schedule, dueDate)) {
    throw invalid("NOT_AN_OCCURRENCE", "วันที่เลือกไม่ใช่รอบของแผนนี้");
  }
  const recorded = await tx.maintenanceScheduleRecord.findUnique({
    where: { scheduleId_dueDate: { scheduleId: schedule.id, dueDate } },
  });
  if (recorded) throw conflict("OCCURRENCE_ALREADY_RECORDED", "รอบนี้บันทึกผลแล้ว");
  if (dueDate > addDays(today, PM_LEAD_DAYS)) {
    throw invalid("OCCURRENCE_TOO_EARLY", `บันทึกได้เฉพาะรอบที่ครบกำหนดภายใน ${PM_LEAD_DAYS} วัน`);
  }
}

export async function recordOccurrence(
  scheduleId: string,
  input: { dueDate: Date; completedOn: Date; result: string; cost?: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  if (!can(context, "maintenance.schedules.perform") && !can(context, MANAGE)) {
    throw denied("FORBIDDEN", "คุณไม่มีสิทธิ์ดำเนินการนี้");
  }
  const today = todayInBangkok(now);

  await withLockedSchedule(scheduleId, context, async (tx, schedule) => {
    if (!canPerformSchedule(context, shapeOf(schedule))) {
      throw outOfScope("บันทึกได้เฉพาะแผนที่คุณรับผิดชอบหรือจัดการ");
    }
    const result = requireText(input.result, "RESULT_REQUIRED", "กรุณาบันทึกผลการดำเนินการ");
    await requireOpenOccurrence(tx, schedule, input.dueDate, today);
    if (input.completedOn > today) {
      throw invalid("DATE_IN_FUTURE", "วันที่เสร็จต้องไม่เกินวันนี้");
    }
    if (input.completedOn < addDays(input.dueDate, -PM_LEAD_DAYS)) {
      throw invalid("OCCURRENCE_TOO_EARLY", "วันที่เสร็จเร็วเกินไปสำหรับรอบนี้");
    }
    if (targetOf(schedule).unavailable) throw targetUnavailable();

    // The work also belongs to the asset's or system's own maintenance history.
    const work = {
      type: "PREVENTIVE" as const,
      status: "COMPLETED" as const,
      title: schedule.title,
      description: `${schedule.scheduleNo} รอบ ${input.dueDate.toISOString().slice(0, 10)}`,
      startedOn: input.completedOn,
      completedOn: input.completedOn,
      result,
      cost: input.cost ?? null,
      createdById: actor.actorUserId,
      closedById: actor.actorUserId,
      createdAt: now,
      closedAt: now,
    };
    const links = schedule.assetId
      ? {
          assetMaintenanceId: (
            await tx.assetMaintenance.create({ data: { ...work, assetId: schedule.assetId } })
          ).id,
        }
      : {
          systemMaintenanceId: (
            await tx.infrastructureMaintenance.create({
              data: { ...work, systemId: schedule.systemId! },
            })
          ).id,
        };

    await tx.maintenanceScheduleRecord.create({
      data: {
        scheduleId,
        dueDate: input.dueDate,
        status: "COMPLETED",
        completedOn: input.completedOn,
        result,
        recordedById: actor.actorUserId,
        createdAt: now,
        ...links,
      },
    });
    await auditRecord(
      tx,
      actor,
      "maintenance.occurrence.completed",
      "maintenance_schedule",
      scheduleId,
      { dueDate: input.dueDate.toISOString(), completedOn: input.completedOn.toISOString() },
    );
  });
}

/** A skipped occurrence still counts against the completion KPI. */
export async function skipOccurrence(
  scheduleId: string,
  input: { dueDate: Date; reason: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, MANAGE);

  await withLockedSchedule(scheduleId, context, async (tx, schedule) => {
    if (!canManageSchedule(context, shapeOf(schedule))) {
      throw outOfScope("แผนนี้อยู่นอกขอบเขตข้อมูลของคุณ");
    }
    const result = requireText(input.reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลที่ข้ามรอบ");
    await requireOpenOccurrence(tx, schedule, input.dueDate, todayInBangkok(now));
    await tx.maintenanceScheduleRecord.create({
      data: {
        scheduleId,
        dueDate: input.dueDate,
        status: "SKIPPED",
        result,
        recordedById: actor.actorUserId,
        createdAt: now,
      },
    });
    await auditRecord(
      tx,
      actor,
      "maintenance.occurrence.skipped",
      "maintenance_schedule",
      scheduleId,
      { dueDate: input.dueDate.toISOString(), reason: result },
    );
  });
}

/** Every due date in the window among the schedules the viewer may see. */
export async function listOccurrences(
  window: { from: Date; to: Date; departmentIds?: readonly string[] },
  context: WorkContext,
  today: Date = todayInBangkok(),
) {
  requireCan(context, READ);
  const where: Prisma.MaintenanceScheduleWhereInput = {
    AND: [
      visibleScheduleWhere(context),
      window.departmentIds ? scheduleDepartmentWhere(window.departmentIds) : {},
    ],
  };
  return collectOccurrences(where, window, today);
}

/** Occurrences from the first one up to a little beyond the next one. */
function openDates(
  schedule: ScheduleWithTarget & { records: Array<{ dueDate: Date }> },
  today: Date,
) {
  const unitDays = { DAY: 1, WEEK: 7, MONTH: 31, YEAR: 366 }[schedule.intervalUnit];
  const horizon = addDays(
    schedule.firstDueDate > today ? schedule.firstDueDate : today,
    schedule.intervalValue * unitDays + PM_LEAD_DAYS,
  );
  const recorded = new Set(schedule.records.map((row) => row.dueDate.getTime()));
  return occurrencesBetween(schedule, schedule.firstDueDate, horizon).filter(
    (date) => !recorded.has(date.getTime()),
  );
}

export async function listSchedules(
  query: {
    page: number;
    pageSize: number;
    q?: string;
    departmentId?: string;
    sort?: "scheduleNo" | "title" | "firstDueDate";
    order?: "asc" | "desc";
  },
  context: WorkContext,
  today: Date = todayInBangkok(),
) {
  requireCan(context, READ);
  const contains = { contains: query.q ?? "", mode: "insensitive" as const };
  const where: Prisma.MaintenanceScheduleWhereInput = {
    AND: [
      visibleScheduleWhere(context),
      query.q
        ? {
            OR: [
              { title: contains },
              { scheduleNo: contains },
              { asset: { OR: [{ name: contains }, { assetCode: contains }] } },
              { system: { OR: [{ name: contains }, { code: contains }] } },
            ],
          }
        : {},
      query.departmentId
        ? scheduleDepartmentWhere(await departmentSubtree(query.departmentId))
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    prisma.maintenanceSchedule.findMany({
      where,
      include: { ...scheduleInclude, records: { select: { dueDate: true } } },
      orderBy: [{ [query.sort ?? "scheduleNo"]: query.order ?? "desc" }, { id: "asc" }],
      ...pageWindow(query),
    }),
    prisma.maintenanceSchedule.count({ where }),
  ]);

  return pageResult(
    rows.map((row) => {
      const open = openDates(row, today);
      const target = targetOf(row);
      return {
        id: row.id,
        scheduleNo: row.scheduleNo,
        title: row.title,
        targetName: target.targetName,
        departmentName: target.departmentName,
        intervalValue: row.intervalValue,
        intervalUnit: row.intervalUnit,
        assigneeName: row.assignee?.displayName ?? null,
        endDate: row.endDate,
        nextDueDate: open[0] ?? null,
        overdueCount: open.filter((date) => date < today).length,
      };
    }),
    total,
    query,
  );
}

export async function getScheduleDetail(
  scheduleId: string,
  context: WorkContext,
  today: Date = todayInBangkok(),
) {
  requireCan(context, READ);
  const schedule = await prisma.maintenanceSchedule.findUnique({
    where: { id: scheduleId },
    include: {
      ...scheduleInclude,
      createdBy: userName,
      records: { include: { recordedBy: userName }, orderBy: { dueDate: "desc" } },
    },
  });
  if (!schedule || !canViewSchedule(context, shapeOf(schedule))) throw scheduleNotFound();

  const open = openDates(schedule, today);
  // Everything that may be recorded now, plus the next one for information.
  const actionable = open.filter((date) => date <= addDays(today, PM_LEAD_DAYS));
  const upcoming = open.slice(actionable.length, actionable.length + 1);
  const target = targetOf(schedule);
  const manages = canManageSchedule(context, shapeOf(schedule));

  return {
    id: schedule.id,
    scheduleNo: schedule.scheduleNo,
    title: schedule.title,
    description: schedule.description,
    intervalValue: schedule.intervalValue,
    intervalUnit: schedule.intervalUnit,
    firstDueDate: schedule.firstDueDate,
    endDate: schedule.endDate,
    assigneePersonnelId: schedule.assigneePersonnelId,
    assigneeName: schedule.assignee?.displayName ?? null,
    createdByName: displayNameOf(schedule.createdBy),
    targetName: target.targetName,
    targetHref: target.href,
    departmentName: target.departmentName,
    open: [...actionable, ...upcoming].map((dueDate) => ({
      dueDate,
      state: occurrenceState(dueDate, null, today),
      recordable: dueDate <= addDays(today, PM_LEAD_DAYS),
    })),
    history: schedule.records.slice(0, HISTORY_LIMIT).map((record) => ({
      id: record.id,
      dueDate: record.dueDate,
      state: occurrenceState(record.dueDate, record, today),
      completedOn: record.completedOn,
      result: record.result,
      recordedByName: displayNameOf(record.recordedBy),
      createdAt: record.createdAt,
    })),
    historyTotal: schedule.records.length,
    canManage: manages,
    canPerform: !target.unavailable && canPerformSchedule(context, shapeOf(schedule)),
  };
}
