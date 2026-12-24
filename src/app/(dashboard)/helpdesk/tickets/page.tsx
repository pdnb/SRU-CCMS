import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions } from "@/components/common/field-utils";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { StatBar, type Stat } from "@/components/common/StatBar";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { listTicketCategories } from "@/modules/helpdesk/config-service";
import {
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  SLA_STATE_LABELS,
  TICKET_STATUS_COLORS,
  TICKET_STATUS_LABELS,
} from "@/modules/helpdesk/labels";
import { requireTicketPage } from "@/modules/helpdesk/page-access";
import { ticketListQuerySchema } from "@/modules/helpdesk/schemas";
import { queryTickets, ticketSummary } from "@/modules/helpdesk/ticket-query-service";
import { can } from "@/modules/work-management/access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "แจ้งปัญหา (Helpdesk)" };

const ALL = { value: "ALL", label: "ทั้งหมด" };

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireTicketPage("/helpdesk/tickets");
  const params = await searchParams;
  const query = ticketListQuerySchema.parse(singleValues(params));
  const staff = can(context, "helpdesk.tickets.read");
  const [result, categories, summary] = await Promise.all([
    queryTickets(context, query),
    listTicketCategories(),
    staff ? ticketSummary(context) : null,
  ]);

  const stats: Stat[] = summary
    ? [
        { title: "เรื่องที่ยังเปิดอยู่", value: summary.open, href: "/helpdesk/tickets?status=OPEN" },
        {
          title: "เกินกำหนด SLA",
          value: summary.overdue,
          href: "/helpdesk/tickets?overdue=1",
          alert: true,
        },
        {
          title: "ยังไม่มอบหมาย",
          value: summary.unassigned,
          href: "/helpdesk/tickets?view=unassigned",
        },
        { title: "รอผู้แจ้งยืนยัน", value: summary.awaitingConfirmation },
        {
          title: `ความพึงพอใจเฉลี่ย (${summary.ratingCount} ราย)`,
          value: summary.averageRating === null ? null : summary.averageRating.toFixed(2),
        },
      ]
    : [];

  return (
    <>
      <PageHeader
        title="แจ้งปัญหา (Helpdesk)"
        description={staff ? "ติดตามเรื่องแจ้งบริการในขอบเขตของคุณ" : "ติดตามเรื่องที่คุณแจ้ง"}
        extra={
          can(context, "helpdesk.tickets.create") ? (
            <LinkButton href="/helpdesk/tickets/new" type="primary">
              แจ้งเรื่องใหม่
            </LinkButton>
          ) : null
        }
      />

      <StatBar items={stats} />

      <SectionCard title={`เรื่องแจ้งบริการ (${result.total})`}>
        <ListFilterForm
          action="/helpdesk/tickets"
          search={query.q}
          searchPlaceholder="เลขที่ หัวข้อ หรือผู้ติดต่อ"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "createdAt", label: "วันที่แจ้ง" },
            { value: "resolutionDueAt", label: "กำหนดแก้ไข" },
            { value: "ticketNo", label: "เลขที่" },
            { value: "priority", label: "ความสำคัญ" },
            { value: "status", label: "สถานะ" },
          ]}
        >
          <FilterSelect
            name="view"
            label="มุมมอง"
            value={query.view}
            options={[
              { value: "all", label: "ทุกเรื่องที่เห็นได้" },
              { value: "mine", label: "เรื่องที่ฉันแจ้ง" },
              { value: "assigned", label: "มอบหมายให้ฉัน" },
              { value: "unassigned", label: "ยังไม่มอบหมาย" },
            ]}
          />
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[
              ALL,
              { value: "OPEN", label: "ยังไม่สิ้นสุด" },
              ...toOptions(TICKET_STATUS_LABELS),
            ]}
          />
          <FilterSelect
            name="priority"
            label="ความสำคัญ"
            value={query.priority}
            options={[ALL, ...toOptions(PRIORITY_LABELS)]}
          />
          <FilterSelect
            name="categoryId"
            label="หมวดหมู่"
            value={query.categoryId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...categories.map((row) => ({ value: row.id, label: row.name })),
            ]}
          />
          <FilterSelect
            name="overdue"
            label="SLA"
            value={query.overdue ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              { value: "1", label: "เฉพาะเกินกำหนด" },
            ]}
          />
        </ListFilterForm>
        <DataTable
          sort={{ by: query.sort, order: query.order }}
          sortable={{ priority: "priority", status: "status", due: "resolutionDueAt" }}
          minWidth={900}
          emptyText="ไม่พบเรื่องตามเงื่อนไข"
          columns={[
            { key: "title", title: "เรื่อง" },
            { key: "assignee", title: "ผู้รับผิดชอบ", width: 170 },
            { key: "priority", title: "ความสำคัญ", width: 110 },
            { key: "status", title: "สถานะ", width: 170 },
            { key: "due", title: "กำหนดแก้ไข", width: 190 },
          ]}
          rows={result.rows.map((ticket) => {
            const late = ticket.sla.resolution === "BREACHED" || ticket.sla.response === "BREACHED";
            return {
              key: ticket.id,
              cells: {
                title: {
                  text: ticket.title,
                  href: `/helpdesk/tickets/${ticket.id}`,
                  sub: `${ticket.ticketNo} · ${ticket.categoryName} · ${ticket.requesterName}`,
                },
                assignee: ticket.assigneeName,
                priority: {
                  tags: [
                    {
                      label: PRIORITY_LABELS[ticket.priority],
                      color: PRIORITY_COLORS[ticket.priority],
                    },
                    ...(ticket.escalationLevel
                      ? [{ label: `ยกระดับ ${ticket.escalationLevel}`, color: "volcano" }]
                      : []),
                  ],
                },
                status: {
                  tags: [
                    {
                      label: TICKET_STATUS_LABELS[ticket.status],
                      color: TICKET_STATUS_COLORS[ticket.status],
                    },
                  ],
                },
                due: {
                  text: ticket.resolutionDueAt
                    ? formatThaiDateTime(ticket.resolutionDueAt)
                    : SLA_STATE_LABELS.NONE,
                  tags: late ? [{ label: "เกิน SLA", color: "red" }] : [],
                },
              },
            };
          })}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/helpdesk/tickets", params, page)}
        />
      </SectionCard>
    </>
  );
}
