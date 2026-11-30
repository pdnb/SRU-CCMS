/** Notifications raised by helpdesk changes. Internal notes never reach requesters. */
import "server-only";
import type { NotificationType, TicketStatus } from "@/generated/prisma/enums";
import { canManageTicket } from "@/modules/helpdesk/access";
import { notify } from "@/modules/notification/notify";
import { usersOfPersonnel, usersWho } from "@/modules/notification/recipients";
import type { Tx } from "@/modules/service-shared/records";

const loadTicket = (tx: Tx, ticketId: string) =>
  tx.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    // The latest assignment still names who worked on a ticket just cancelled.
    include: { assignments: { orderBy: [{ assignedAt: "desc" }, { id: "desc" }], take: 1 } },
  });

type Ticket = Awaited<ReturnType<typeof loadTicket>>;

const about = (ticket: Ticket, type: NotificationType, title: string) => ({
  type,
  title,
  body: `${ticket.ticketNo} ${ticket.title}`,
  linkPath: `/helpdesk/tickets/${ticket.id}`,
  entityType: "ticket",
  entityId: ticket.id,
});

const assigneeUsers = (tx: Tx, ticket: Ticket) =>
  usersOfPersonnel(
    tx,
    ticket.assignments.map((row) => row.personnelId),
  );

async function notifyManagers(
  tx: Tx,
  ticket: Ticket,
  type: NotificationType,
  title: string,
  actorUserId: string,
): Promise<void> {
  await notify(tx, {
    ...about(ticket, type, title),
    recipients: await usersWho(tx, "helpdesk.tickets.manage", (context) =>
      canManageTicket(context, ticket),
    ),
    actorUserId,
  });
}

export async function notifyTicketCreated(tx: Tx, ticketId: string, actorUserId: string) {
  const ticket = await loadTicket(tx, ticketId);
  await notifyManagers(tx, ticket, "TICKET_CREATED", "มีเรื่องแจ้งใหม่", actorUserId);
}

export async function notifyTicketEscalated(tx: Tx, ticketId: string, actorUserId: string) {
  const ticket = await loadTicket(tx, ticketId);
  await notifyManagers(tx, ticket, "TICKET_ESCALATED", "เรื่องแจ้งถูกยกระดับ", actorUserId);
}

export async function notifyTicketAssigned(tx: Tx, ticketId: string, actorUserId: string) {
  const ticket = await loadTicket(tx, ticketId);
  await notify(tx, {
    ...about(ticket, "TICKET_ASSIGNED", "คุณได้รับมอบหมายเรื่องแจ้ง"),
    recipients: await assigneeUsers(tx, ticket),
    actorUserId,
  });
}

export async function notifyTicketStatus(
  tx: Tx,
  ticketId: string,
  from: TicketStatus,
  to: TicketStatus,
  actorUserId: string,
): Promise<void> {
  const reopened = from === "RESOLVED" && to === "IN_PROGRESS";
  if (!reopened && to !== "RESOLVED" && to !== "CLOSED" && to !== "CANCELLED") return;

  const ticket = await loadTicket(tx, ticketId);

  if (to === "RESOLVED") {
    await notify(tx, {
      ...about(ticket, "TICKET_RESOLVED", "เรื่องแจ้งแก้ไขแล้ว รอผู้แจ้งยืนยัน"),
      recipients: [ticket.requesterId],
      actorUserId,
    });
    return;
  }

  const assignees = await assigneeUsers(tx, ticket);
  const closedTitle = to === "CLOSED" ? "เรื่องแจ้งปิดแล้ว" : "เรื่องแจ้งถูกยกเลิก";
  await notify(tx, {
    ...(reopened
      ? about(ticket, "TICKET_REOPENED", "ผู้แจ้งยังพบปัญหา")
      : about(ticket, "TICKET_CLOSED", closedTitle)),
    recipients: reopened ? assignees : [ticket.requesterId, ...assignees],
    actorUserId,
  });
}

export async function notifyTicketComment(
  tx: Tx,
  ticketId: string,
  isInternal: boolean,
  actorUserId: string,
): Promise<void> {
  const ticket = await loadTicket(tx, ticketId);
  const assignees = await assigneeUsers(tx, ticket);
  // The requester may also be the assignee; an internal note still skips them.
  const recipients = isInternal
    ? assignees.filter((userId) => userId !== ticket.requesterId)
    : [ticket.requesterId, ...assignees];

  await notify(tx, {
    ...about(ticket, "TICKET_COMMENTED", "มีความคิดเห็นใหม่ในเรื่องแจ้ง"),
    recipients,
    actorUserId,
  });
}
