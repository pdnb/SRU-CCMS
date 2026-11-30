import "server-only";
import type { TicketStatus } from "@/generated/prisma/enums";
import { formatThaiDate } from "@/lib/datetime/format";
import { prisma } from "@/lib/db/prisma";
import { visibleTicketWhere } from "@/modules/helpdesk/access";
import { PRIORITY_LABELS, SLA_STATE_LABELS, TICKET_STATUS_LABELS } from "@/modules/helpdesk/labels";
import { slaState } from "@/modules/helpdesk/sla";
import { measure } from "@/modules/kpi/rules";
import type { ReportColumn } from "@/modules/reporting/model";
import { bangkokDay } from "@/modules/reporting/period";
import { inUnit, type ReportScope } from "@/modules/reporting/report-scope";
import type { WorkContext } from "@/modules/work-management/access";

export async function fetchTickets(scope: ReportScope, context: WorkContext, status?: string) {
  return prisma.ticket.findMany({
    where: {
      AND: [
        visibleTicketWhere(context),
        { ...inUnit(scope.departmentIds), createdAt: scope.window.instants },
        status ? { status: status as TicketStatus } : {},
      ],
    },
    include: { department: { select: { name: true } }, category: { select: { name: true } } },
    orderBy: [{ createdAt: "asc" }, { ticketNo: "asc" }],
  });
}

export type TicketRecord = Awaited<ReturnType<typeof fetchTickets>>[number];

const resolutionState = (record: TicketRecord, now: Date) =>
  record.status === "CANCELLED"
    ? "NONE"
    : slaState({
        due: record.resolutionDueAt,
        doneAt: record.resolvedAt,
        pausedAt: record.waitingSince,
        now,
      });

export function summarizeTickets(records: readonly TicketRecord[], now: Date) {
  const rated = records.filter((record) => record.satisfactionRating !== null);

  return {
    total: records.length,
    resolved: records.filter((record) => record.resolvedAt).length,
    open: records.filter((record) => !["RESOLVED", "CLOSED", "CANCELLED"].includes(record.status))
      .length,
    slaBreached: records.filter((record) => resolutionState(record, now) === "BREACHED").length,
    /** `null` when nobody rated a ticket. */
    satisfaction: measure(
      "AVERAGE",
      rated.reduce((sum, record) => sum + record.satisfactionRating!, 0),
      rated.length,
    ),
  };
}

export const ticketColumns: ReportColumn[] = [
  { key: "ticketNo", title: "เลขที่เรื่อง", type: "text", weight: 1.4 },
  { key: "title", title: "เรื่อง", type: "text", weight: 3 },
  { key: "category", title: "หมวดหมู่", type: "text", weight: 1.3 },
  { key: "department", title: "หน่วยผู้รับ", type: "text", weight: 1.5 },
  { key: "priority", title: "ความสำคัญ", type: "text" },
  { key: "status", title: "สถานะ", type: "text", weight: 1.3 },
  { key: "createdOn", title: "วันที่แจ้ง", type: "text", weight: 1.1, sortKey: "createdKey" },
  { key: "resolvedOn", title: "วันที่แก้ไข", type: "text", weight: 1.1, sortKey: "resolvedKey" },
  { key: "sla", title: "SLA แก้ไข", type: "text", weight: 1.1 },
  { key: "rating", title: "คะแนน", type: "number", weight: 0.7 },
];

export function ticketRow(record: TicketRecord, now: Date) {
  return {
    ticketNo: record.ticketNo,
    title: record.title,
    category: record.category.name,
    department: record.department.name,
    priority: PRIORITY_LABELS[record.priority],
    status: TICKET_STATUS_LABELS[record.status],
    createdOn: formatThaiDate(bangkokDay(record.createdAt)),
    createdKey: record.createdAt.toISOString(),
    resolvedOn: record.resolvedAt ? formatThaiDate(bangkokDay(record.resolvedAt)) : null,
    resolvedKey: record.resolvedAt?.toISOString() ?? null,
    sla: SLA_STATE_LABELS[resolutionState(record, now)],
    rating: record.satisfactionRating,
  };
}
