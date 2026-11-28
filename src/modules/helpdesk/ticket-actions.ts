/** What the viewer may do with a ticket now. Pages hide controls with this. */
import type { TicketStatus } from "@/generated/prisma/enums";
import {
  canManageTicket,
  isAgentView,
  isRequester,
  isTicketAssignee,
  type TicketAccessShape,
} from "@/modules/helpdesk/access";
import { isTicketClosed, MAX_ESCALATION_LEVEL } from "@/modules/helpdesk/ticket-lifecycle";
import type { WorkContext } from "@/modules/work-management/access";

export function ticketCapabilities(
  context: WorkContext,
  ticket: TicketAccessShape & {
    status: TicketStatus;
    resolvedById: string | null;
    escalationLevel: number;
  },
) {
  const { status } = ticket;
  const open = !isTicketClosed(status);
  const unresolved = open && status !== "RESOLVED";
  const manages = canManageTicket(context, ticket);
  const assignee = isTicketAssignee(context, ticket);
  const resolvedByViewer = ticket.resolvedById === context.userId;
  const awaiting = status === "RESOLVED" && isRequester(context, ticket);

  return {
    assign: manages && unresolved,
    reclassify: manages && unresolved,
    start: assignee && status === "ASSIGNED",
    pause: assignee && status === "IN_PROGRESS",
    resume: assignee && status === "WAITING",
    resolve: assignee && status === "IN_PROGRESS",
    escalate: (assignee || manages) && unresolved && ticket.escalationLevel < MAX_ESCALATION_LEVEL,
    confirm: awaiting && !resolvedByViewer,
    reject: awaiting,
    closeWithoutConfirmation: manages && status === "RESOLVED" && !resolvedByViewer,
    cancel: unresolved && (manages || (status === "NEW" && isRequester(context, ticket))),
    comment: open,
    internalNote: open && isAgentView(context, ticket),
    attach: open && (isRequester(context, ticket) || assignee || manages),
  };
}

export type TicketCapabilities = ReturnType<typeof ticketCapabilities>;
