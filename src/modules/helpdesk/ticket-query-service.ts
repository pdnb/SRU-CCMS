import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import { canViewAsset, visibleAssetWhere } from "@/modules/asset-management/access";
import {
  canManageTicket,
  canViewTicket,
  isAgentView,
  visibleTicketWhere,
} from "@/modules/helpdesk/access";
import { assignableWhere } from "@/modules/helpdesk/assignment-rules";
import type { TicketListQuery } from "@/modules/helpdesk/schemas";
import { slaState } from "@/modules/helpdesk/sla";
import { ticketCapabilities } from "@/modules/helpdesk/ticket-actions";
import { CLOSED_TICKET_STATUSES } from "@/modules/helpdesk/ticket-lifecycle";
import { ticketNotFound, ticketShape } from "@/modules/helpdesk/ticket-transaction";
import { pageResult, pageWindow } from "@/modules/service-shared/schemas";
import type { WorkContext } from "@/modules/work-management/access";

const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

const userName = {
  select: { username: true, email: true, profile: { select: { displayName: true } } },
} satisfies Prisma.UserDefaultArgs;

const openWhere = (): Prisma.TicketWhereInput => ({
  status: { notIn: [...CLOSED_TICKET_STATUSES] },
});

/** Database form of "a deadline has been missed and the ticket is still open". */
function overdueWhere(now: Date): Prisma.TicketWhereInput {
  return {
    AND: [
      openWhere(),
      {
        OR: [
          { firstRespondedAt: null, responseDueAt: { lt: now } },
          {
            resolvedAt: null,
            resolutionDueAt: { lt: now },
            // A clock stopped before the deadline is not overdue.
            OR: [
              { waitingSince: null },
              { waitingSince: { gt: prisma.ticket.fields.resolutionDueAt } },
            ],
          },
        ],
      },
    ],
  };
}

function slaOf(
  ticket: {
    responseDueAt: Date | null;
    resolutionDueAt: Date | null;
    firstRespondedAt: Date | null;
    resolvedAt: Date | null;
    waitingSince: Date | null;
  },
  now: Date,
) {
  return {
    response: slaState({ due: ticket.responseDueAt, doneAt: ticket.firstRespondedAt, now }),
    resolution: slaState({
      due: ticket.resolutionDueAt,
      doneAt: ticket.resolvedAt,
      pausedAt: ticket.waitingSince,
      now,
    }),
  };
}

export async function queryTickets(
  context: WorkContext,
  query: TicketListQuery,
  now: Date = new Date(),
) {
  const filters: Prisma.TicketWhereInput[] = [visibleTicketWhere(context)];

  if (query.status === "OPEN") filters.push(openWhere());
  else if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.priority !== "ALL") filters.push({ priority: query.priority });
  if (query.categoryId) filters.push({ categoryId: query.categoryId });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.view === "mine") filters.push({ requesterId: context.userId });
  if (query.view === "assigned") {
    filters.push({
      assignments: { some: { endedAt: null, personnelId: context.personnelId ?? NO_MATCH_ID } },
    });
  }
  if (query.view === "unassigned") {
    filters.push(openWhere(), { assignments: { none: { endedAt: null } } });
  }
  if (query.overdue) filters.push(overdueWhere(now));
  if (query.q) {
    filters.push({
      OR: [
        { ticketNo: { contains: query.q, mode: "insensitive" } },
        { title: { contains: query.q, mode: "insensitive" } },
        { contactName: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.TicketWhereInput = { AND: filters };
  const primaryOrder: Prisma.TicketOrderByWithRelationInput =
    query.sort === "resolutionDueAt"
      ? { resolutionDueAt: { sort: query.order, nulls: "last" } }
      : { [query.sort]: query.order };

  const [tickets, total] = await Promise.all([
    prisma.ticket.findMany({
      where,
      orderBy: [primaryOrder, { ticketNo: "desc" }],
      ...pageWindow(query),
      include: {
        category: { select: { name: true } },
        requester: userName,
        assignments: {
          where: { endedAt: null },
          select: { personnel: { select: { displayName: true } } },
        },
      },
    }),
    prisma.ticket.count({ where }),
  ]);

  return pageResult(
    tickets.map((ticket) => ({
      id: ticket.id,
      ticketNo: ticket.ticketNo,
      title: ticket.title,
      status: ticket.status,
      priority: ticket.priority,
      categoryName: ticket.category.name,
      requesterName: ticket.contactName ?? displayNameOf(ticket.requester),
      assigneeName: ticket.assignments[0]?.personnel.displayName ?? null,
      resolutionDueAt: ticket.resolutionDueAt,
      escalationLevel: ticket.escalationLevel,
      sla: slaOf(ticket, now),
    })),
    total,
    query,
  );
}

export type TicketListRow = Awaited<ReturnType<typeof queryTickets>>["rows"][number];

export async function ticketSummary(context: WorkContext, now: Date = new Date()) {
  const visible = visibleTicketWhere(context);
  const count = (...extra: Prisma.TicketWhereInput[]) =>
    prisma.ticket.count({ where: { AND: [visible, ...extra] } });

  const [open, overdue, unassigned, awaiting, rating] = await Promise.all([
    count(openWhere()),
    count(overdueWhere(now)),
    count(openWhere(), { assignments: { none: { endedAt: null } } }),
    count({ status: "RESOLVED" }),
    prisma.ticket.aggregate({
      where: { AND: [visible, { satisfactionRating: { not: null } }] },
      _avg: { satisfactionRating: true },
      _count: { satisfactionRating: true },
    }),
  ]);

  return {
    open,
    overdue,
    unassigned,
    awaitingConfirmation: awaiting,
    averageRating: rating._avg.satisfactionRating,
    ratingCount: rating._count.satisfactionRating,
  };
}

const detailInclude = {
  category: { select: { id: true, name: true } },
  department: { select: { name: true } },
  team: { select: { name: true } },
  asset: {
    select: { id: true, assetCode: true, name: true, departmentId: true, holderPersonnelId: true },
  },
  slaPolicy: { select: { name: true } },
  requester: userName,
  resolvedBy: userName,
  closedBy: userName,
  assignments: {
    orderBy: [{ assignedAt: "asc" }, { id: "asc" }],
    include: { personnel: { select: { displayName: true } } },
  },
  histories: { include: { actor: userName } },
  comments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { author: userName } },
  attachments: {
    where: { deletedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { uploadedBy: userName },
  },
} satisfies Prisma.TicketInclude;

/** Tie-break for entries written in the same instant. */
const ACTION_ORDER = { CREATED: 0, RECLASSIFIED: 1, ASSIGNED: 2, ESCALATED: 3, STATUS: 4 } as const;

export async function getTicketDetail(
  ticketId: string,
  context: WorkContext,
  now: Date = new Date(),
) {
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: detailInclude,
  });
  if (!ticket) throw ticketNotFound();

  const current = ticket.assignments.filter((row) => row.endedAt === null);
  const shape = ticketShape({ ...ticket, assignments: current });
  if (!canViewTicket(context, shape)) throw ticketNotFound();

  const agent = isAgentView(context, shape);
  const comments = ticket.comments.filter((comment) => agent || !comment.isInternal);
  const timeline = [...ticket.histories]
    .sort(
      (a, b) =>
        a.createdAt.getTime() - b.createdAt.getTime() ||
        ACTION_ORDER[a.action] - ACTION_ORDER[b.action],
    )
    // Requesters follow progress; escalations are an internal matter.
    .filter((entry) => agent || entry.action !== "ESCALATED")
    .map((entry) => ({
      id: entry.id,
      action: entry.action,
      toStatus: entry.toStatus,
      detail: entry.detail,
      note: agent || entry.action === "STATUS" ? entry.note : null,
      actorName: displayNameOf(entry.actor),
      createdAt: entry.createdAt,
    }));

  const asset = ticket.asset;

  return {
    ticket,
    agent,
    requesterName: displayNameOf(ticket.requester),
    resolvedByName: ticket.resolvedBy ? displayNameOf(ticket.resolvedBy) : null,
    closedByName: ticket.closedBy ? displayNameOf(ticket.closedBy) : null,
    assigneeName: current[0]?.personnel.displayName ?? null,
    assigneePersonnelId: current[0]?.personnelId ?? null,
    canOpenAsset: asset ? canViewAsset(context, asset) : false,
    comments: comments.map((comment) => ({
      id: comment.id,
      body: comment.body,
      isInternal: comment.isInternal,
      authorName: displayNameOf(comment.author),
      createdAt: comment.createdAt,
    })),
    attachments: ticket.attachments.map((file) => ({
      id: file.id,
      name: file.originalName,
      sizeBytes: file.sizeBytes,
      sha256: file.sha256,
      createdAt: file.createdAt,
      uploadedById: file.uploadedById,
      uploadedByName: displayNameOf(file.uploadedBy),
    })),
    timeline,
    sla: slaOf(ticket, now),
    /** The moment `sla` was judged at. */
    asOf: now,
    manages: canManageTicket(context, ticket),
    can: ticketCapabilities(context, {
      ...shape,
      status: ticket.status,
      resolvedById: ticket.resolvedById,
      escalationLevel: ticket.escalationLevel,
    }),
  };
}

export type TicketDetail = Awaited<ReturnType<typeof getTicketDetail>>;

/** Choices for the assignment control; empty unless the viewer manages the ticket. */
export async function listAssignableStaff(ticketId: string, context: WorkContext) {
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket || !canManageTicket(context, ticket)) return [];

  return prisma.personnel.findMany({
    where: assignableWhere(context, ticket),
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    select: { id: true, displayName: true },
  });
}

/** Assets a requester may attach to a new ticket: their own plus what they can read. */
export function listLinkableAssets(context: WorkContext) {
  const own = { holderPersonnelId: context.personnelId ?? NO_MATCH_ID };

  const readable = visibleAssetWhere(context);
  // Prisma drops an empty filter inside OR, so "no restriction" is handled here.
  const unrestricted = Object.keys(readable).length === 0;

  return prisma.asset.findMany({
    where: { status: { not: "RETIRED" }, ...(unrestricted ? {} : { OR: [own, readable] }) },
    orderBy: { assetCode: "asc" },
    take: 500,
    select: { id: true, assetCode: true, name: true },
  });
}

/** Open tickets the viewer may link to other records. */
export function listLinkableTickets(context: WorkContext) {
  return prisma.ticket.findMany({
    where: { AND: [visibleTicketWhere(context), openWhere()] },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, ticketNo: true, title: true },
  });
}
