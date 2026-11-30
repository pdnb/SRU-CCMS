import "server-only";
import type { CalendarCategory, CalendarVisibility } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import type { ActorContext } from "@/modules/identity/user-service";
import { departmentAncestors } from "@/modules/organization/subtree";
import { canManageEvent, visibleEventWhere } from "@/modules/calendar/access";
import { dateWindow, bangkokDay } from "@/modules/reporting/period";
import {
  auditRecord,
  changedFields,
  requireActiveDepartment,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  invalid,
  missing,
  outOfScope,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";
import { userName } from "@/modules/work-management/task-query-service";

const MANAGE = "calendar.events.manage";
const MAX_EVENT_DAYS = 366;
const DAY_MS = 86_400_000;

export interface EventInput {
  title: string;
  description?: string;
  category: CalendarCategory;
  visibility: CalendarVisibility;
  departmentId?: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  location?: string;
}

const eventNotFound = () => missing("EVENT_NOT_FOUND", "ไม่พบกิจกรรมที่ระบุ");

/** The viewer's own department and its parents. */
export async function memberDepartments(context: WorkContext): Promise<string[]> {
  if (!context.personnelId) return [];
  const assignment = await prisma.personnelAssignment.findFirst({
    where: { personnelId: context.personnelId, endDate: null },
    select: { departmentId: true },
  });
  return assignment ? departmentAncestors(assignment.departmentId) : [];
}

function period(input: EventInput): { startsAt: Date; endsAt: Date } {
  let { startsAt, endsAt } = input;

  if (input.allDay) {
    const [first, last] = [bangkokDay(startsAt), bangkokDay(endsAt)];
    if (last < first) throw invalid("INVALID_DATE_RANGE", "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม");
    const window = dateWindow(first, last);
    [startsAt, endsAt] = [window.instants.gte, window.instants.lt];
  } else if (endsAt <= startsAt) {
    throw invalid("INVALID_DATE_RANGE", "เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม");
  }
  if (endsAt.getTime() - startsAt.getTime() > MAX_EVENT_DAYS * DAY_MS) {
    throw invalid("EVENT_TOO_LONG", "กิจกรรมยาวได้ไม่เกิน 1 ปี");
  }

  return { startsAt, endsAt };
}

async function prepare(tx: Tx, input: EventInput, context: WorkContext) {
  const departmentId = input.visibility === "DEPARTMENT" ? (input.departmentId ?? null) : null;
  if (input.visibility === "DEPARTMENT") {
    if (!departmentId) throw invalid("DEPARTMENT_REQUIRED", "กรุณาเลือกหน่วยงานของกิจกรรม");
    await requireActiveDepartment(tx, departmentId);
  }
  if (!canManageEvent(context, { visibility: input.visibility, departmentId })) {
    throw outOfScope(
      departmentId ? "หน่วยงานนี้อยู่นอกขอบเขตข้อมูลของคุณ" : "กิจกรรมระดับองค์กรต้องใช้ขอบเขตข้อมูลทั้งระบบ",
    );
  }

  return {
    title: requireText(input.title, "TITLE_REQUIRED", "กรุณาระบุชื่อกิจกรรม"),
    description: input.description ?? null,
    category: input.category,
    visibility: input.visibility,
    departmentId,
    allDay: input.allDay,
    location: input.location ?? null,
    ...period(input),
  };
}

export async function createEvent(
  input: EventInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireCan(context, MANAGE);

  return transaction(async (tx) => {
    const data = await prepare(tx, input, context);
    const event = await tx.calendarEvent.create({
      data: { ...data, createdById: actor.actorUserId },
    });
    await auditRecord(tx, actor, "calendar.event.created", "calendar_event", event.id, {
      title: event.title,
      startsAt: event.startsAt.toISOString(),
    });
    return event.id;
  });
}

/** Locks the event and checks authority over the audience it has now. */
async function withManagedEvent<T>(
  eventId: string,
  context: WorkContext,
  run: (tx: Tx, event: Awaited<ReturnType<Tx["calendarEvent"]["findUniqueOrThrow"]>>) => Promise<T>,
): Promise<T> {
  requireCan(context, MANAGE);
  const memberOf = await memberDepartments(context);

  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM calendar_events WHERE id = ${eventId}::uuid FOR UPDATE`;
    const event = await tx.calendarEvent.findFirst({
      where: { AND: [{ id: eventId }, visibleEventWhere(context, memberOf)] },
    });
    if (!event) throw eventNotFound();
    if (!canManageEvent(context, event)) throw outOfScope("กิจกรรมนี้อยู่นอกขอบเขตข้อมูลของคุณ");
    if (event.status === "CANCELLED") {
      throw conflict("EVENT_CANCELLED", "กิจกรรมนี้ถูกยกเลิกแล้ว จึงแก้ไขไม่ได้");
    }
    return run(tx, event);
  });
}

export async function updateEvent(
  eventId: string,
  input: EventInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  await withManagedEvent(eventId, context, async (tx, event) => {
    const data = await prepare(tx, input, context);
    await tx.calendarEvent.update({ where: { id: eventId }, data });
    await auditRecord(
      tx,
      actor,
      "calendar.event.updated",
      "calendar_event",
      eventId,
      changedFields(event, data),
    );
  });
}

export async function cancelEvent(
  eventId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  await withManagedEvent(eventId, context, async (tx) => {
    const cancelReason = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการยกเลิก").slice(
      0,
      500,
    );
    await tx.calendarEvent.update({
      where: { id: eventId },
      data: { status: "CANCELLED", cancelReason },
    });
    await auditRecord(tx, actor, "calendar.event.cancelled", "calendar_event", eventId, {
      reason: cancelReason,
    });
  });
}

export async function getEvent(eventId: string, context: WorkContext) {
  requireCan(context, "calendar.events.read");
  const event = await prisma.calendarEvent.findFirst({
    where: { AND: [{ id: eventId }, visibleEventWhere(context, await memberDepartments(context))] },
    include: { department: { select: { name: true } }, createdBy: userName },
  });
  if (!event) throw eventNotFound();

  return {
    id: event.id,
    title: event.title,
    description: event.description,
    category: event.category,
    visibility: event.visibility,
    departmentId: event.departmentId,
    departmentName: event.department?.name ?? null,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    allDay: event.allDay,
    location: event.location,
    status: event.status,
    cancelReason: event.cancelReason,
    createdByName: displayNameOf(event.createdBy),
    canManage: event.status === "SCHEDULED" && canManageEvent(context, event),
  };
}
