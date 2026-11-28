/** Ticket authorization (ADR-0007 §1). Pure; services and pages share it. */
import type { Prisma } from "@/generated/prisma/client";
import {
  can,
  canManageUnit,
  scopeFor,
  type UnitShape,
  type WorkContext,
} from "@/modules/work-management/access";

export interface TicketAccessShape extends UnitShape {
  requesterId: string;
  /** Current assignee only. */
  assigneePersonnelId: string | null;
}

const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

export const canManageTicket = (context: WorkContext, ticket: UnitShape): boolean =>
  canManageUnit(context, "helpdesk.tickets.manage", ticket);

export const isRequester = (context: WorkContext, ticket: TicketAccessShape): boolean =>
  ticket.requesterId === context.userId;

export function isTicketAssignee(context: WorkContext, ticket: TicketAccessShape): boolean {
  return (
    can(context, "helpdesk.tickets.work") &&
    context.personnelId !== null &&
    ticket.assigneePersonnelId === context.personnelId
  );
}

function readCovers(context: WorkContext, ticket: UnitShape): boolean {
  switch (scopeFor(context, "helpdesk.tickets.read")) {
    case "ALL":
      return true;
    case "DEPARTMENT":
      return context.departmentIds.includes(ticket.departmentId);
    case "TEAM":
      return ticket.teamId !== null && context.teamIds.includes(ticket.teamId);
    default:
      return false;
  }
}

/** Staff see internal notes and reasons; a requester sees the public record. */
export function isAgentView(context: WorkContext, ticket: TicketAccessShape): boolean {
  return (
    isTicketAssignee(context, ticket) ||
    readCovers(context, ticket) ||
    canManageTicket(context, ticket)
  );
}

const hasAnyTicketAccess = (context: WorkContext): boolean =>
  can(context, "helpdesk.tickets.create") || can(context, "helpdesk.tickets.read");

export function canViewTicket(context: WorkContext, ticket: TicketAccessShape): boolean {
  return (
    (hasAnyTicketAccess(context) && isRequester(context, ticket)) || isAgentView(context, ticket)
  );
}

/** Database form of `canViewTicket`; integration tests keep the two consistent. */
export function visibleTicketWhere(context: WorkContext): Prisma.TicketWhereInput {
  const readScope = scopeFor(context, "helpdesk.tickets.read");
  const manageScope = scopeFor(context, "helpdesk.tickets.manage");
  if (readScope === "ALL" || manageScope === "ALL") return {};

  const any: Prisma.TicketWhereInput[] = [];
  if (hasAnyTicketAccess(context)) any.push({ requesterId: context.userId });
  if (context.personnelId && can(context, "helpdesk.tickets.work")) {
    any.push({ assignments: { some: { personnelId: context.personnelId, endedAt: null } } });
  }
  if (readScope === "DEPARTMENT" || manageScope === "DEPARTMENT") {
    any.push({ departmentId: { in: [...context.departmentIds] } });
  }
  if (readScope === "TEAM") any.push({ teamId: { in: [...context.teamIds] } });
  if (manageScope === "TEAM") any.push({ teamId: { in: [...context.ledTeamIds] } });

  return any.length > 0 ? { OR: any } : { id: NO_MATCH_ID };
}
