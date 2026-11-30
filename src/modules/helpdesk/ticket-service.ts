import "server-only";
import {
  notifyTicketAssigned,
  notifyTicketComment,
  notifyTicketCreated,
  notifyTicketEscalated,
} from "@/modules/notification/events/ticket-events";
import type { TicketPriority } from "@/generated/prisma/enums";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewAsset } from "@/modules/asset-management/access";
import {
  canManageTicket,
  isAgentView,
  isRequester,
  isTicketAssignee,
} from "@/modules/helpdesk/access";
import { PRIORITY_LABELS } from "@/modules/helpdesk/labels";
import { assignableWhere } from "@/modules/helpdesk/assignment-rules";
import {
  dueDates,
  rescheduleDue,
  resumedResolutionDue,
  selectPolicy,
} from "@/modules/helpdesk/sla";
import { isTicketClosed, MAX_ESCALATION_LEVEL } from "@/modules/helpdesk/ticket-lifecycle";
import {
  addHistory,
  auditTicket,
  changeTicketStatus,
  invalidTicketStatus,
  ticketClosed,
  ticketShape,
  withLockedTicket,
  type LockedTicket,
} from "@/modules/helpdesk/ticket-transaction";
import { nextDocumentNumber, transaction, type Tx } from "@/modules/service-shared/records";
import { can, type WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  denied,
  invalid,
  outOfScope,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";

export interface CreateTicketInput {
  title: string;
  description: string;
  categoryId: string;
  priority: TicketPriority;
  assetId?: string;
  contactName?: string;
  contactPhone?: string;
  location?: string;
}

async function requireCategory(tx: Tx, categoryId: string) {
  const category = await tx.ticketCategory.findUnique({ where: { id: categoryId } });
  if (!category?.isActive) {
    throw invalid("CATEGORY_UNAVAILABLE", "หมวดหมู่ที่เลือกใช้งานไม่ได้");
  }
  return category;
}

async function policyFor(tx: Tx, priority: TicketPriority, categoryId: string) {
  const policies = await tx.slaPolicy.findMany({ where: { priority, isActive: true } });
  return selectPolicy(policies, priority, categoryId);
}

export async function createTicket(
  input: CreateTicketInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, "helpdesk.tickets.create");

  return transaction(async (tx) => {
    const category = await requireCategory(tx, input.categoryId);

    if (input.assetId) {
      const asset = await tx.asset.findUnique({ where: { id: input.assetId } });
      if (!asset || !canViewAsset(context, asset)) {
        throw invalid("ASSET_NOT_FOUND", "ไม่พบทรัพย์สินที่เลือก");
      }
    }

    const policy = await policyFor(tx, input.priority, category.id);
    const ticket = await tx.ticket.create({
      data: {
        ...input,
        ticketNo: await nextDocumentNumber(tx, "TKT", now),
        departmentId: category.departmentId,
        teamId: category.teamId,
        requesterId: actor.actorUserId,
        slaPolicyId: policy?.id,
        ...dueDates(now, policy),
        createdAt: now,
      },
    });

    await addHistory(tx, ticket.id, actor, { action: "CREATED", toStatus: "NEW", createdAt: now });
    await auditTicket(tx, actor, "helpdesk.ticket.created", ticket.id, {
      ticketNo: ticket.ticketNo,
      title: ticket.title,
      priority: ticket.priority,
      categoryId: category.id,
    });
    await notifyTicketCreated(tx, ticket.id, actor.actorUserId);

    return ticket.id;
  });
}

function assertManages(context: WorkContext, ticket: LockedTicket): void {
  if (!canManageTicket(context, ticket)) throw outOfScope();
}

function assertUnresolved(ticket: LockedTicket): void {
  if (isTicketClosed(ticket.status)) throw ticketClosed();
  if (ticket.status === "RESOLVED") throw invalidTicketStatus();
}

async function endAssignment(tx: Tx, ticket: LockedTicket, actor: ActorContext, now: Date) {
  await tx.ticketAssignment.updateMany({
    where: { ticketId: ticket.id, endedAt: null },
    data: { endedAt: now, endedById: actor.actorUserId },
  });
}

export async function assignTicket(
  ticketId: string,
  input: { personnelId: string; note?: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, "helpdesk.tickets.manage");

  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    assertManages(context, ticket);
    assertUnresolved(ticket);
    if (ticketShape(ticket).assigneePersonnelId === input.personnelId) return;

    const person = await tx.personnel.findUnique({ where: { id: input.personnelId } });
    if (person?.status !== "ACTIVE") {
      throw invalid("ASSIGNEE_NOT_ACTIVE", "มอบหมายได้เฉพาะบุคลากรที่อยู่ในสถานะปฏิบัติงาน");
    }
    const able = await tx.personnel.count({
      where: { AND: [{ id: person.id }, assignableWhere()] },
    });
    if (able === 0) {
      throw invalid("ASSIGNEE_CANNOT_WORK", "บุคลากรนี้ไม่มีบัญชีที่ปฏิบัติงาน Helpdesk ได้");
    }
    const permitted = await tx.personnel.count({
      where: { AND: [{ id: person.id }, assignableWhere(context, ticket)] },
    });
    if (permitted === 0) {
      throw denied("ASSIGNEE_OUT_OF_SCOPE", "บุคลากรนี้อยู่นอกขอบเขตการมอบหมายของคุณ");
    }

    await endAssignment(tx, ticket, actor, now);
    await tx.ticketAssignment.create({
      data: {
        ticketId,
        personnelId: person.id,
        assignedById: actor.actorUserId,
        assignedAt: now,
        note: input.note,
      },
    });
    await addHistory(tx, ticketId, actor, {
      action: "ASSIGNED",
      detail: `มอบหมายให้ ${person.displayName}`,
      note: input.note,
      createdAt: now,
    });
    await auditTicket(tx, actor, "helpdesk.ticket.assigned", ticketId, {
      before: ticketShape(ticket).assigneePersonnelId,
      after: person.id,
    });
    await notifyTicketAssigned(tx, ticketId, actor.actorUserId);

    if (ticket.status === "NEW") {
      await changeTicketStatus(tx, ticket, "ASSIGNED", actor, { now });
    }
  });
}

/** Runs a step that only the current assignee may take. */
function asAssignee<T>(
  ticketId: string,
  context: WorkContext,
  run: (tx: Tx, ticket: LockedTicket) => Promise<T>,
): Promise<T> {
  requireCan(context, "helpdesk.tickets.work");

  return withLockedTicket(ticketId, context, async (tx, ticket) => {
    if (!isTicketAssignee(context, ticketShape(ticket))) {
      throw denied("NOT_ASSIGNEE", "ดำเนินการได้เฉพาะผู้ที่ได้รับมอบหมาย");
    }
    return run(tx, ticket);
  });
}

export async function startTicket(
  ticketId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await asAssignee(ticketId, context, async (tx, ticket) => {
    if (ticket.status !== "ASSIGNED") throw invalidTicketStatus();
    await changeTicketStatus(tx, ticket, "IN_PROGRESS", actor, {
      now,
      data: { firstRespondedAt: ticket.firstRespondedAt ?? now },
    });
  });
}

export async function pauseTicket(
  ticketId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await asAssignee(ticketId, context, async (tx, ticket) => {
    if (ticket.status !== "IN_PROGRESS") throw invalidTicketStatus();
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุสาเหตุที่ต้องรอ");
    await changeTicketStatus(tx, ticket, "WAITING", actor, {
      now,
      note,
      data: { waitingSince: now },
    });
  });
}

export async function resumeTicket(
  ticketId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await asAssignee(ticketId, context, async (tx, ticket) => {
    if (ticket.status !== "WAITING") throw invalidTicketStatus();
    await changeTicketStatus(tx, ticket, "IN_PROGRESS", actor, {
      now,
      data: {
        waitingSince: null,
        resolutionDueAt: resumedResolutionDue(ticket.resolutionDueAt, ticket.waitingSince!, now),
      },
    });
  });
}

export async function resolveTicket(
  ticketId: string,
  resolution: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await asAssignee(ticketId, context, async (tx, ticket) => {
    if (ticket.status !== "IN_PROGRESS") throw invalidTicketStatus();
    const text = requireText(resolution, "RESOLUTION_REQUIRED", "กรุณาบันทึกวิธีแก้ไข");
    await changeTicketStatus(tx, ticket, "RESOLVED", actor, {
      now,
      note: text,
      data: {
        resolution: text,
        resolvedAt: now,
        resolvedById: actor.actorUserId,
        firstRespondedAt: ticket.firstRespondedAt ?? now,
      },
    });
  });
}

function assertAwaitingRequester(context: WorkContext, ticket: LockedTicket): void {
  if (!isRequester(context, ticketShape(ticket))) {
    throw denied("NOT_REQUESTER", "เฉพาะผู้แจ้งเท่านั้นที่ยืนยันผลได้");
  }
  if (ticket.status !== "RESOLVED") throw invalidTicketStatus();
}

const ownResolution = () => denied("OWN_RESOLUTION", "ผู้ที่บันทึกการแก้ไขยืนยันปิดเรื่องเองไม่ได้");

export async function confirmTicket(
  ticketId: string,
  input: { rating: number; comment?: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    assertAwaitingRequester(context, ticket);
    if (ticket.resolvedById === actor.actorUserId) throw ownResolution();
    if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
      throw invalid("INVALID_RATING", "กรุณาให้คะแนน 1–5");
    }

    await changeTicketStatus(tx, ticket, "CLOSED", actor, {
      now,
      note: input.comment,
      data: {
        closedAt: now,
        closedById: actor.actorUserId,
        satisfactionRating: input.rating,
        satisfactionComment: input.comment,
      },
    });
  });
}

export async function rejectResolution(
  ticketId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    assertAwaitingRequester(context, ticket);
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุปัญหาที่ยังพบ");

    // The resolution deadline is deliberately left as it was (ADR-0007 §3).
    await changeTicketStatus(tx, ticket, "IN_PROGRESS", actor, {
      now,
      note,
      data: {
        resolution: null,
        resolvedAt: null,
        resolvedById: null,
        reopenCount: { increment: 1 },
      },
    });
  });
}

export async function closeWithoutConfirmation(
  ticketId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, "helpdesk.tickets.manage");

  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    assertManages(context, ticket);
    if (ticket.status !== "RESOLVED") throw invalidTicketStatus();
    if (ticket.resolvedById === actor.actorUserId) throw ownResolution();
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลที่ปิดโดยไม่มีการยืนยัน");

    await changeTicketStatus(tx, ticket, "CLOSED", actor, {
      now,
      note,
      data: { closedAt: now, closedById: actor.actorUserId, closedWithoutConfirmation: true },
    });
  });
}

export async function cancelTicket(
  ticketId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    const withdrawing = isRequester(context, ticketShape(ticket)) && ticket.status === "NEW";
    if (!withdrawing && !canManageTicket(context, ticket)) {
      throw denied("FORBIDDEN", "ผู้แจ้งถอนเรื่องได้ก่อนมีการมอบหมายเท่านั้น");
    }
    assertUnresolved(ticket);
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการยกเลิก");

    await endAssignment(tx, ticket, actor, now);
    await changeTicketStatus(tx, ticket, "CANCELLED", actor, {
      now,
      note,
      data: { cancelledAt: now, waitingSince: null },
    });
  });
}

export async function escalateTicket(
  ticketId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  if (!can(context, "helpdesk.tickets.work") && !can(context, "helpdesk.tickets.manage")) {
    throw denied("FORBIDDEN", "คุณไม่มีสิทธิ์ดำเนินการนี้");
  }

  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    if (!isTicketAssignee(context, ticketShape(ticket)) && !canManageTicket(context, ticket)) {
      throw denied("FORBIDDEN", "ยกระดับได้เฉพาะผู้รับผิดชอบหรือผู้จัดการเรื่อง");
    }
    assertUnresolved(ticket);
    if (ticket.escalationLevel >= MAX_ESCALATION_LEVEL) {
      throw conflict("ESCALATION_LIMIT", `ยกระดับได้ไม่เกินระดับ ${MAX_ESCALATION_LEVEL}`);
    }
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการยกระดับ");
    const level = ticket.escalationLevel + 1;

    await tx.ticket.update({ where: { id: ticketId }, data: { escalationLevel: level } });
    await addHistory(tx, ticketId, actor, {
      action: "ESCALATED",
      detail: `ยกระดับเป็นระดับ ${level}`,
      note,
      createdAt: now,
    });
    await auditTicket(tx, actor, "helpdesk.ticket.escalated", ticketId, { level });
    await notifyTicketEscalated(tx, ticketId, actor.actorUserId);
  });
}

export async function reclassifyTicket(
  ticketId: string,
  input: { categoryId: string; priority: TicketPriority; reason: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, "helpdesk.tickets.manage");

  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    assertManages(context, ticket);
    assertUnresolved(ticket);
    const note = requireText(input.reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลที่เปลี่ยน");

    const moved = input.categoryId !== ticket.categoryId;
    if (!moved && input.priority === ticket.priority) return;

    const category = moved ? await requireCategory(tx, input.categoryId) : null;
    const policy = await policyFor(tx, input.priority, input.categoryId);
    const next = dueDates(ticket.createdAt, policy);

    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        categoryId: input.categoryId,
        priority: input.priority,
        ...(category ? { departmentId: category.departmentId, teamId: category.teamId } : {}),
        slaPolicyId: policy?.id ?? null,
        responseDueAt: rescheduleDue(
          ticket.responseDueAt,
          next.responseDueAt,
          now,
          ticket.firstRespondedAt,
        ),
        resolutionDueAt: rescheduleDue(
          ticket.resolutionDueAt,
          next.resolutionDueAt,
          // A paused clock is judged at the moment it stopped.
          ticket.waitingSince ?? now,
          null,
        ),
      },
    });
    await addHistory(tx, ticketId, actor, {
      action: "RECLASSIFIED",
      detail: `ความสำคัญ ${PRIORITY_LABELS[input.priority]}${category ? ` · หมวด ${category.name}` : ""}`,
      note,
      createdAt: now,
    });
    await auditTicket(tx, actor, "helpdesk.ticket.reclassified", ticketId, {
      before: { categoryId: ticket.categoryId, priority: ticket.priority },
      after: { categoryId: input.categoryId, priority: input.priority },
    });
  });
}

export async function addTicketComment(
  ticketId: string,
  input: { body: string; isInternal: boolean },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    const shape = ticketShape(ticket);
    const agent = isAgentView(context, shape);
    if (input.isInternal && !agent) {
      throw denied("FORBIDDEN", "ผู้แจ้งบันทึกข้อความภายในไม่ได้");
    }
    // Read-only viewers (auditors) can see a ticket but not write on it.
    const participates =
      isRequester(context, shape) ||
      isTicketAssignee(context, shape) ||
      canManageTicket(context, shape);
    if (!participates) throw denied("FORBIDDEN", "แสดงความคิดเห็นได้เฉพาะผู้เกี่ยวข้องกับเรื่อง");
    if (isTicketClosed(ticket.status)) throw ticketClosed();

    const body = requireText(input.body, "COMMENT_REQUIRED", "กรุณาพิมพ์ข้อความ");
    const comment = await tx.ticketComment.create({
      data: {
        ticketId,
        authorId: actor.actorUserId,
        body,
        isInternal: input.isInternal,
        createdAt: now,
      },
    });

    if (!input.isInternal && !isRequester(context, shape) && !ticket.firstRespondedAt) {
      await tx.ticket.update({ where: { id: ticketId }, data: { firstRespondedAt: now } });
    }
    await auditTicket(tx, actor, "helpdesk.ticket.commented", ticketId, {
      commentId: comment.id,
      isInternal: input.isInternal,
    });
    await notifyTicketComment(tx, ticketId, input.isInternal, actor.actorUserId);
  });
}
