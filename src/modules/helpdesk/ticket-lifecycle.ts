/** Ticket status rules (ADR-0007 §2). Pure. */
import type { TicketStatus } from "@/generated/prisma/enums";

const TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  NEW: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["WAITING", "RESOLVED", "CANCELLED"],
  WAITING: ["IN_PROGRESS", "CANCELLED"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: [],
  CANCELLED: [],
};

export const CLOSED_TICKET_STATUSES: readonly TicketStatus[] = ["CLOSED", "CANCELLED"];

export function canTransitionTicket(from: TicketStatus, to: TicketStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isTicketClosed(status: TicketStatus): boolean {
  return CLOSED_TICKET_STATUSES.includes(status);
}

export const MAX_ESCALATION_LEVEL = 3;
