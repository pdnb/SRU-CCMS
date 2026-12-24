import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions } from "@/components/common/field-utils";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { queryIncidents } from "@/modules/infrastructure/infra-query-service";
import {
  INCIDENT_STATUS_COLORS,
  INCIDENT_STATUS_LABELS,
  SEVERITY_COLORS,
  SEVERITY_LABELS,
} from "@/modules/infrastructure/labels";
import { incidentListQuerySchema } from "@/modules/infrastructure/schemas";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "เหตุขัดข้อง" };

const ALL = { value: "ALL", label: "ทั้งหมด" };

export default async function IncidentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage(
    "infrastructure.systems.read",
    "/infrastructure/incidents",
  );
  const params = await searchParams;
  const query = incidentListQuerySchema.parse(singleValues(params));
  const result = await queryIncidents(context, query);

  return (
    <>
      <PageHeader
        title="เหตุขัดข้องโครงสร้างพื้นฐาน"
        extra={
          can(context, "infrastructure.incidents.report") ? (
            <LinkButton href="/infrastructure/incidents/new" type="primary">
              บันทึกเหตุขัดข้อง
            </LinkButton>
          ) : null
        }
      />
      <SectionCard title={`เหตุขัดข้อง (${result.total})`}>
        <ListFilterForm
          action="/infrastructure/incidents"
          search={query.q}
          searchPlaceholder="เลขที่ หัวข้อ หรือรหัสระบบ"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "occurredAt", label: "เวลาเกิดเหตุ" },
            { value: "incidentNo", label: "เลขที่" },
            { value: "severity", label: "ความรุนแรง" },
            { value: "status", label: "สถานะ" },
          ]}
        >
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[
              ALL,
              { value: "ACTIVE", label: "ยังไม่แก้ไข" },
              ...toOptions(INCIDENT_STATUS_LABELS),
            ]}
          />
          <FilterSelect
            name="severity"
            label="ความรุนแรง"
            value={query.severity}
            options={[ALL, ...toOptions(SEVERITY_LABELS)]}
          />
        </ListFilterForm>
        <DataTable
          sort={{ by: query.sort, order: query.order }}
          sortable={{ occurred: "occurredAt", severity: "severity", status: "status" }}
          minWidth={900}
          emptyText="ไม่พบเหตุขัดข้องตามเงื่อนไข"
          columns={[
            { key: "title", title: "เหตุขัดข้อง" },
            { key: "occurred", title: "เกิดเหตุ", width: 180 },
            { key: "owner", title: "ผู้รับผิดชอบ", width: 170 },
            { key: "severity", title: "ความรุนแรง", width: 110 },
            { key: "status", title: "สถานะ", width: 140 },
          ]}
          rows={result.rows.map((incident) => ({
            key: incident.id,
            cells: {
              title: {
                text: incident.title,
                href: `/infrastructure/incidents/${incident.id}`,
                sub: `${incident.incidentNo} · ${incident.system.code} ${incident.system.name}`,
              },
              occurred: formatThaiDateTime(incident.occurredAt),
              owner: incident.owner?.displayName ?? null,
              severity: {
                tags: [
                  {
                    label: SEVERITY_LABELS[incident.severity],
                    color: SEVERITY_COLORS[incident.severity],
                  },
                ],
              },
              status: {
                tags: [
                  {
                    label: INCIDENT_STATUS_LABELS[incident.status],
                    color: INCIDENT_STATUS_COLORS[incident.status],
                  },
                ],
              },
            },
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/infrastructure/incidents", params, page)}
        />
      </SectionCard>
    </>
  );
}
