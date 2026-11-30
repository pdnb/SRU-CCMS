import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { DutyType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { departmentSubtree } from "@/modules/organization/subtree";
import { canRoster } from "@/modules/calendar/access";
import { monthWindow } from "@/modules/reporting/period";
import { auditRecord, transaction, type Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  invalid,
  missing,
  outOfScope,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";

const MANAGE = "calendar.duties.manage";
const MAX_DUTY_MS = 24 * 3_600_000;
const OUTSIDE = "บุคลากรคนนี้อยู่นอกขอบเขตการจัดเวรของคุณ";

export interface DutyInput {
  personnelId: string;
  type: DutyType;
  startsAt: Date;
  endsAt: Date;
  location?: string;
  note?: string;
}

const rosterPerson = {
  id: true,
  displayName: true,
  status: true,
  assignments: { where: { endDate: null }, select: { departmentId: true } },
  teamMemberships: { where: { endDate: null }, select: { teamId: true } },
} satisfies Prisma.PersonnelSelect;

const teamsOf = (person: { teamMemberships: Array<{ teamId: string }> }) =>
  person.teamMemberships.map((membership) => membership.teamId);

/**
 * One relation at a time: Prisma loads several in parallel, which a transaction
 * cannot do on its single connection.
 */
async function currentUnits(tx: Tx, personnelId: string) {
  const assignment = await tx.personnelAssignment.findFirst({
    where: { personnelId, endDate: null },
    select: { departmentId: true },
  });
  const memberships = await tx.teamMember.findMany({
    where: { personnelId, endDate: null },
    select: { teamId: true },
  });
  return {
    departmentId: assignment?.departmentId ?? null,
    teamIds: teamsOf({ teamMemberships: memberships }),
  };
}

/** Locks the person so two rosterings of the same person run one at a time. */
async function lockPerson(tx: Tx, personnelId: string) {
  await tx.$queryRaw`SELECT id FROM personnel WHERE id = ${personnelId}::uuid FOR UPDATE`;
  return tx.personnel.findUnique({
    where: { id: personnelId },
    select: { id: true, status: true },
  });
}

export async function createDuty(
  input: DutyInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, MANAGE);
  if (input.endsAt <= input.startsAt) {
    throw invalid("INVALID_DATE_RANGE", "เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม");
  }
  if (input.endsAt.getTime() - input.startsAt.getTime() > MAX_DUTY_MS) {
    throw invalid("DUTY_TOO_LONG", "เวรหนึ่งรายการยาวได้ไม่เกิน 24 ชั่วโมง");
  }
  if (input.endsAt <= now) throw invalid("DUTY_IN_PAST", "จัดเวรย้อนหลังที่สิ้นสุดแล้วไม่ได้");

  return transaction(async (tx) => {
    const person = await lockPerson(tx, input.personnelId);
    if (person?.status !== "ACTIVE") {
      throw conflict("PERSONNEL_NOT_ACTIVE", "เลือกได้เฉพาะบุคลากรที่อยู่ในสถานะปฏิบัติงาน");
    }
    const { departmentId, teamIds } = await currentUnits(tx, person.id);
    if (!departmentId) {
      throw conflict("NO_DEPARTMENT", "บุคลากรคนนี้ยังไม่มีหน่วยงานสังกัด");
    }
    if (!canRoster(context, { departmentId, teamIds })) throw outOfScope(OUTSIDE);

    const overlapping = await tx.dutySchedule.findFirst({
      where: {
        personnelId: person.id,
        status: "SCHEDULED",
        startsAt: { lt: input.endsAt },
        endsAt: { gt: input.startsAt },
      },
    });
    if (overlapping) throw conflict("DUTY_OVERLAP", "บุคลากรคนนี้มีเวรในช่วงเวลาดังกล่าวแล้ว");

    const duty = await tx.dutySchedule.create({
      data: { ...input, departmentId, createdById: actor.actorUserId },
    });
    await auditRecord(tx, actor, "calendar.duty.created", "duty_schedule", duty.id, {
      personnelId: person.id,
      startsAt: duty.startsAt.toISOString(),
      endsAt: duty.endsAt.toISOString(),
    });
    return duty.id;
  });
}

export async function cancelDuty(
  dutyId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, MANAGE);

  await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM duty_schedules WHERE id = ${dutyId}::uuid FOR UPDATE`;
    const duty = await tx.dutySchedule.findUnique({ where: { id: dutyId } });
    if (!duty) throw missing("DUTY_NOT_FOUND", "ไม่พบรายการเวร");
    const { teamIds } = await currentUnits(tx, duty.personnelId);
    if (!canRoster(context, { departmentId: duty.departmentId, teamIds })) {
      throw outOfScope(OUTSIDE);
    }
    if (duty.status === "CANCELLED") throw conflict("DUTY_CANCELLED", "เวรนี้ถูกยกเลิกแล้ว");
    if (duty.endsAt <= now) {
      throw conflict("DUTY_FINISHED", "เวรที่สิ้นสุดแล้วเป็นประวัติ จึงยกเลิกไม่ได้");
    }

    const cancelReason = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการยกเลิก").slice(
      0,
      500,
    );
    await tx.dutySchedule.update({
      where: { id: dutyId },
      data: { status: "CANCELLED", cancelReason },
    });
    await auditRecord(tx, actor, "calendar.duty.cancelled", "duty_schedule", dutyId, {
      reason: cancelReason,
    });
  });
}

/** One month of the roster. Everyone with calendar access may read it. */
export async function listDuties(
  query: { month: string; departmentId?: string; personnelId?: string },
  context: WorkContext,
  now: Date = new Date(),
) {
  requireCan(context, "calendar.events.read");
  const { instants } = monthWindow(query.month);
  const rows = await prisma.dutySchedule.findMany({
    where: {
      startsAt: { lt: instants.lt },
      endsAt: { gt: instants.gte },
      ...(query.departmentId
        ? { departmentId: { in: await departmentSubtree(query.departmentId) } }
        : {}),
      ...(query.personnelId ? { personnelId: query.personnelId } : {}),
    },
    include: { personnel: { select: rosterPerson }, department: { select: { name: true } } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    personnelId: row.personnelId,
    personName: row.personnel.displayName,
    departmentName: row.department.name,
    type: row.type,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    location: row.location,
    note: row.note,
    status: row.status,
    cancelReason: row.cancelReason,
    canCancel:
      row.status === "SCHEDULED" &&
      row.endsAt > now &&
      canRoster(context, { departmentId: row.departmentId, teamIds: teamsOf(row.personnel) }),
  }));
}

/** Active people the viewer may roster. */
export async function dutyPersonnelOptions(context: WorkContext) {
  requireCan(context, MANAGE);
  const people = await prisma.personnel.findMany({
    where: { status: "ACTIVE", assignments: { some: { endDate: null } } },
    select: rosterPerson,
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
  });

  return people
    .filter((person) =>
      canRoster(context, {
        departmentId: person.assignments[0]!.departmentId,
        teamIds: teamsOf(person),
      }),
    )
    .map((person) => ({ value: person.id, label: person.displayName }));
}
