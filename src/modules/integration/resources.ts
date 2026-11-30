/**
 * What the API exposes. Fields are listed one by one so a new column is never
 * published by accident. Visibility comes from the modules' own filters.
 */
import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import { visibleTicketWhere } from "@/modules/helpdesk/access";
import { ticketNotFound } from "@/modules/helpdesk/ticket-transaction";
import { can, type WorkContext } from "@/modules/work-management/access";
import { denied } from "@/modules/work-management/errors";
import { userName } from "@/modules/work-management/task-query-service";

export function requireTicketReader(context: WorkContext): void {
  if (!can(context, "helpdesk.tickets.read") && !can(context, "helpdesk.tickets.create")) {
    throw denied("FORBIDDEN", "บัญชีเจ้าของโทเค็นไม่มีสิทธิ์อ่านเรื่องแจ้ง");
  }
}

export async function getApiTicket(context: WorkContext, ticketId: string) {
  requireTicketReader(context);
  if (!z.uuid().safeParse(ticketId).success) throw ticketNotFound();

  const ticket = await prisma.ticket.findFirst({
    where: { AND: [{ id: ticketId }, visibleTicketWhere(context)] },
    include: {
      category: { select: { name: true } },
      requester: userName,
      assignments: {
        where: { endedAt: null },
        select: { personnel: { select: { displayName: true } } },
      },
    },
  });
  if (!ticket) throw ticketNotFound();

  return {
    id: ticket.id,
    ticketNo: ticket.ticketNo,
    title: ticket.title,
    description: ticket.description,
    status: ticket.status,
    priority: ticket.priority,
    categoryName: ticket.category.name,
    requesterName: ticket.contactName ?? displayNameOf(ticket.requester),
    assigneeName: ticket.assignments[0]?.personnel.displayName ?? null,
    resolution: ticket.resolution,
    responseDueAt: ticket.responseDueAt,
    resolutionDueAt: ticket.resolutionDueAt,
    resolvedAt: ticket.resolvedAt,
    closedAt: ticket.closedAt,
    createdAt: ticket.createdAt,
  };
}
