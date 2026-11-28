import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { IncidentStatus, SeverityLevel } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewTicket } from "@/modules/helpdesk/access";
import { ticketShape } from "@/modules/helpdesk/ticket-transaction";
import { canReportOn, canViewSystem, managesIncidents } from "@/modules/infrastructure/access";
import { canViewIncident } from "@/modules/infrastructure/incident-access";
import { canTransitionIncident } from "@/modules/infrastructure/incident-lifecycle";
import { systemNotFound } from "@/modules/infrastructure/system-service";
import {
  auditRecord,
  changedFields,
  nextDocumentNumber,
  requireActivePersonnel,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  denied,
  invalid,
  missing,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";

export const incidentNotFound = () => missing("INCIDENT_NOT_FOUND", "ไม่พบเหตุขัดข้อง");

const invalidIncidentStatus = () =>
  conflict("INVALID_INCIDENT_STATUS", "สถานะปัจจุบันไม่รองรับการดำเนินการนี้");

const audit = (
  tx: Tx,
  actor: ActorContext,
  action: string,
  incidentId: string,
  changes: Prisma.InputJsonValue,
) => auditRecord(tx, actor, action, "infrastructure_incident", incidentId, changes);

const lockedInclude = { system: true } satisfies Prisma.InfrastructureIncidentInclude;
type LockedIncident = Prisma.InfrastructureIncidentGetPayload<{ include: typeof lockedInclude }>;

function withLockedIncident<T>(
  incidentId: string,
  context: WorkContext,
  run: (tx: Tx, incident: LockedIncident) => Promise<T>,
): Promise<T> {
  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM infrastructure_incidents WHERE id = ${incidentId}::uuid FOR UPDATE`;
    const incident = await tx.infrastructureIncident.findUnique({
      where: { id: incidentId },
      include: lockedInclude,
    });
    if (!incident || !canViewIncident(context, incident)) throw incidentNotFound();
    if (incident.status === "CLOSED" || incident.status === "CANCELLED") {
      throw conflict("INCIDENT_CLOSED", "เหตุขัดข้องนี้สิ้นสุดแล้ว จึงแก้ไขไม่ได้");
    }
    return run(tx, incident);
  });
}

/** Moving an incident along: reporters for the system, its owner, or managers. */
export function mayProgress(
  context: WorkContext,
  incident: { ownerPersonnelId: string | null; system: Parameters<typeof canReportOn>[1] },
): boolean {
  const own = context.personnelId !== null && incident.ownerPersonnelId === context.personnelId;
  return own || canReportOn(context, incident.system) || managesIncidents(context, incident.system);
}

function requireProgress(context: WorkContext, incident: LockedIncident): void {
  if (!mayProgress(context, incident)) {
    throw denied("FORBIDDEN", "คุณไม่มีสิทธิ์ดำเนินการกับเหตุขัดข้องนี้");
  }
}

function requireManager(context: WorkContext, incident: LockedIncident): void {
  if (!managesIncidents(context, incident.system)) {
    throw denied("FORBIDDEN", "ดำเนินการได้เฉพาะผู้จัดการเหตุขัดข้อง");
  }
}

async function addUpdate(
  tx: Tx,
  incident: LockedIncident,
  to: IncidentStatus,
  note: string,
  actor: ActorContext,
  now: Date,
): Promise<void> {
  await tx.infrastructureIncidentUpdate.create({
    data: {
      incidentId: incident.id,
      fromStatus: incident.status,
      toStatus: to,
      note,
      authorId: actor.actorUserId,
      createdAt: now,
    },
  });
}

async function moveIncident(
  tx: Tx,
  incident: LockedIncident,
  to: IncidentStatus,
  note: string,
  actor: ActorContext,
  now: Date,
  data: Prisma.InfrastructureIncidentUncheckedUpdateInput = {},
): Promise<void> {
  if (!canTransitionIncident(incident.status, to)) throw invalidIncidentStatus();

  await tx.infrastructureIncident.update({
    where: { id: incident.id },
    data: { ...data, status: to },
  });
  await addUpdate(tx, incident, to, note, actor, now);
  await audit(tx, actor, "infrastructure.incident.status_changed", incident.id, {
    from: incident.status,
    to,
  });
}

export interface ReportIncidentInput {
  systemId: string;
  title: string;
  description: string;
  severity: SeverityLevel;
  occurredAt: Date;
  impact?: string;
  ownerPersonnelId?: string;
  ticketId?: string;
}

export async function reportIncident(
  input: ReportIncidentInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, "infrastructure.incidents.report");

  return transaction(async (tx) => {
    const system = await tx.infrastructureSystem.findUnique({ where: { id: input.systemId } });
    if (!system || !canViewSystem(context, system)) throw systemNotFound();
    if (!canReportOn(context, system)) {
      throw denied("OUT_OF_SCOPE", "ระบบนี้อยู่นอกขอบเขตข้อมูลของคุณ");
    }
    if (system.status === "RETIRED") {
      throw conflict("SYSTEM_RETIRED", "ระบบนี้จำหน่ายแล้ว");
    }
    if (input.occurredAt > now) {
      throw invalid("DATE_IN_FUTURE", "เวลาเกิดเหตุต้องไม่เกินเวลาปัจจุบัน");
    }
    if (input.ownerPersonnelId) await requireActivePersonnel(tx, input.ownerPersonnelId);
    if (input.ticketId) {
      const ticket = await tx.ticket.findUnique({
        where: { id: input.ticketId },
        include: { assignments: { where: { endedAt: null } } },
      });
      if (!ticket || !canViewTicket(context, ticketShape(ticket))) {
        throw invalid("TICKET_NOT_FOUND", "ไม่พบเรื่องแจ้งที่เลือก");
      }
    }

    const incident = await tx.infrastructureIncident.create({
      data: {
        ...input,
        incidentNo: await nextDocumentNumber(tx, "INC", now),
        reportedById: actor.actorUserId,
        createdAt: now,
        updates: {
          create: {
            toStatus: "OPEN",
            note: "บันทึกเหตุขัดข้อง",
            authorId: actor.actorUserId,
            createdAt: now,
          },
        },
      },
    });
    await audit(tx, actor, "infrastructure.incident.reported", incident.id, {
      incidentNo: incident.incidentNo,
      systemId: system.id,
      severity: incident.severity,
    });

    return incident.id;
  });
}

const requireNote = (note: string) => requireText(note, "NOTE_REQUIRED", "กรุณาบันทึกรายละเอียด");

export async function addIncidentNote(
  incidentId: string,
  note: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedIncident(incidentId, context, async (tx, incident) => {
    requireProgress(context, incident);
    await addUpdate(tx, incident, incident.status, requireNote(note), actor, now);
    await audit(tx, actor, "infrastructure.incident.noted", incidentId, {});
  });
}

export async function investigateIncident(
  incidentId: string,
  note: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedIncident(incidentId, context, async (tx, incident) => {
    requireProgress(context, incident);
    if (incident.status !== "OPEN") throw invalidIncidentStatus();
    await moveIncident(tx, incident, "INVESTIGATING", requireNote(note), actor, now);
  });
}

export async function resolveIncident(
  incidentId: string,
  input: { resolution: string; resolvedAt: Date; rootCause?: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedIncident(incidentId, context, async (tx, incident) => {
    requireProgress(context, incident);
    const resolution = requireText(input.resolution, "RESOLUTION_REQUIRED", "กรุณาบันทึกวิธีแก้ไข");
    if (input.resolvedAt < incident.occurredAt || input.resolvedAt > now) {
      throw invalid("INVALID_RESOLVED_TIME", "เวลาที่แก้ไขเสร็จต้องอยู่ระหว่างเวลาเกิดเหตุและเวลาปัจจุบัน");
    }
    await moveIncident(tx, incident, "RESOLVED", resolution, actor, now, {
      resolution,
      resolvedAt: input.resolvedAt,
      rootCause: input.rootCause?.trim() || incident.rootCause,
    });
  });
}

export async function reopenIncident(
  incidentId: string,
  note: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedIncident(incidentId, context, async (tx, incident) => {
    requireProgress(context, incident);
    if (incident.status !== "RESOLVED") throw invalidIncidentStatus();
    await moveIncident(tx, incident, "INVESTIGATING", requireNote(note), actor, now, {
      resolvedAt: null,
      resolution: null,
    });
  });
}

export async function closeIncident(
  incidentId: string,
  rootCause: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, "infrastructure.incidents.manage");

  await withLockedIncident(incidentId, context, async (tx, incident) => {
    requireManager(context, incident);
    const cause = requireText(rootCause, "ROOT_CAUSE_REQUIRED", "กรุณาระบุสาเหตุที่แท้จริงก่อนปิดเหตุ");
    await moveIncident(tx, incident, "CLOSED", cause, actor, now, {
      rootCause: cause,
      closedAt: now,
    });
  });
}

export async function cancelIncident(
  incidentId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, "infrastructure.incidents.manage");

  await withLockedIncident(incidentId, context, async (tx, incident) => {
    requireManager(context, incident);
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการยกเลิก");
    await moveIncident(tx, incident, "CANCELLED", note, actor, now);
  });
}

export async function updateIncident(
  incidentId: string,
  input: { severity: SeverityLevel; impact?: string; ownerPersonnelId?: string },
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "infrastructure.incidents.manage");

  await withLockedIncident(incidentId, context, async (tx, incident) => {
    requireManager(context, incident);
    const next = {
      severity: input.severity,
      impact: input.impact ?? null,
      ownerPersonnelId: input.ownerPersonnelId ?? null,
    };
    if (next.ownerPersonnelId && next.ownerPersonnelId !== incident.ownerPersonnelId) {
      await requireActivePersonnel(tx, next.ownerPersonnelId);
    }
    const changes = changedFields(incident, next);
    if (Object.keys(changes).length === 0) return;

    await tx.infrastructureIncident.update({ where: { id: incidentId }, data: next });
    await audit(tx, actor, "infrastructure.incident.updated", incidentId, changes);
  });
}

export async function findVisibleIncident(incidentId: string, context: WorkContext) {
  const incident = await prisma.infrastructureIncident.findUnique({
    where: { id: incidentId },
    include: lockedInclude,
  });
  if (!incident || !canViewIncident(context, incident)) throw incidentNotFound();
  return incident;
}
