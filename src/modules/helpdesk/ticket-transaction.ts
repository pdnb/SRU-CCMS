import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { TicketHistoryAction, TicketStatus } from "@/generated/prisma/enums";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewTicket, type TicketAccessShape } from "@/modules/helpdesk/access";
import { canTransitionTicket } from "@/modules/helpdesk/ticket-lifecycle";
import { notifyTicketStatus } from "@/modules/notification/events/ticket-events";
import { auditRecord, transaction, type Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, missing } from "@/modules/work-management/errors";

export const ticketNotFound = () => missing("TICKET_NOT_FOUND", "ไม่พบเรื่องแจ้งที่ระบุ");

export const invalidTicketStatus = () =>
  conflict("INVALID_TICKET_STATUS", "สถานะปัจจุบันของเรื่องไม่รองรับการดำเนินการนี้");

export const ticketClosed = () => conflict("TICKET_CLOSED", "เรื่องนี้สิ้นสุดแล้ว จึงแก้ไขไม่ได้");

const lockedInclude = {
  assignments: { where: { endedAt: null } },
} satisfies Prisma.TicketInclude;

export type LockedTicket = Prisma.TicketGetPayload<{ include: typeof lockedInclude }>;

export function ticketShape(ticket: {
  departmentId: string;
  teamId: string | null;
  requesterId: string;
  assignments: ReadonlyArray<{ personnelId: string }>;
}): TicketAccessShape {
  return {
    departmentId: ticket.departmentId,
    teamId: ticket.teamId,
    requesterId: ticket.requesterId,
    assigneePersonnelId: ticket.assignments[0]?.personnelId ?? null,
  };
}

/** Every ticket mutation runs with the row locked and visibility re-checked. */
export function withLockedTicket<T>(
  ticketId: string,
  context: WorkContext,
  run: (tx: Tx, ticket: LockedTicket) => Promise<T>,
): Promise<T> {
  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM tickets WHERE id = ${ticketId}::uuid FOR UPDATE`;
    const ticket = await tx.ticket.findUnique({ where: { id: ticketId }, include: lockedInclude });

    if (!ticket || !canViewTicket(context, ticketShape(ticket))) throw ticketNotFound();

    return run(tx, ticket);
  });
}

export async function addHistory(
  tx: Tx,
  ticketId: string,
  actor: ActorContext,
  entry: {
    action: TicketHistoryAction;
    fromStatus?: TicketStatus;
    toStatus?: TicketStatus;
    detail?: string;
    note?: string;
    createdAt: Date;
  },
): Promise<void> {
  await tx.ticketHistory.create({ data: { ticketId, actorId: actor.actorUserId, ...entry } });
}

export const auditTicket = (
  tx: Tx,
  actor: ActorContext,
  action: string,
  ticketId: string,
  changes?: Prisma.InputJsonValue,
) => auditRecord(tx, actor, action, "ticket", ticketId, changes);

/** The only way a ticket changes status: validated, recorded and audited. */
export async function changeTicketStatus(
  tx: Tx,
  ticket: { id: string; status: TicketStatus },
  to: TicketStatus,
  actor: ActorContext,
  options: { now: Date; note?: string; data?: Prisma.TicketUncheckedUpdateInput },
): Promise<void> {
  const from = ticket.status;
  if (!canTransitionTicket(from, to)) throw invalidTicketStatus();

  await tx.ticket.update({ where: { id: ticket.id }, data: { ...options.data, status: to } });
  await addHistory(tx, ticket.id, actor, {
    action: "STATUS",
    fromStatus: from,
    toStatus: to,
    note: options.note,
    createdAt: options.now,
  });
  await auditTicket(tx, actor, "helpdesk.ticket.status_changed", ticket.id, { from, to });
  await notifyTicketStatus(tx, ticket.id, from, to, actor.actorUserId);
  ticket.status = to;
}
