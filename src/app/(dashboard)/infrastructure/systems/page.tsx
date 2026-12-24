import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions } from "@/components/common/field-utils";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { querySystems } from "@/modules/infrastructure/infra-query-service";
import {
  SEVERITY_COLORS,
  SEVERITY_LABELS,
  SYSTEM_STATUS_COLORS,
  SYSTEM_STATUS_LABELS,
  SYSTEM_TYPE_LABELS,
} from "@/modules/infrastructure/labels";
import { systemListQuerySchema } from "@/modules/infrastructure/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ทะเบียนโครงสร้างพื้นฐาน" };

const ALL = { value: "ALL", label: "ทั้งหมด" };

export default async function SystemsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage(
    "infrastructure.systems.read",
    "/infrastructure/systems",
  );
  const params = await searchParams;
  const query = systemListQuerySchema.parse(singleValues(params));
  const [result, departments] = await Promise.all([
    querySystems(context, query),
    allDepartmentOptions(),
  ]);

  return (
    <>
      <PageHeader
        title="ทะเบียนโครงสร้างพื้นฐาน"
        description="เครื่องแม่ข่าย อุปกรณ์เครือข่าย Wi-Fi วงจร และบริการ"
        extra={
          can(context, "infrastructure.systems.manage") ? (
            <LinkButton href="/infrastructure/systems/new" type="primary">
              ขึ้นทะเบียนระบบ
            </LinkButton>
          ) : null
        }
      />
      <SectionCard title={`ระบบ (${result.total})`}>
        <ListFilterForm
          action="/infrastructure/systems"
          search={query.q}
          searchPlaceholder="รหัส ชื่อ hostname หรือ SSID"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "code", label: "รหัส" },
            { value: "name", label: "ชื่อ" },
            { value: "criticality", label: "ระดับความสำคัญ" },
            { value: "status", label: "สถานะ" },
          ]}
        >
          <FilterSelect
            name="type"
            label="ประเภท"
            value={query.type}
            options={[ALL, ...toOptions(SYSTEM_TYPE_LABELS)]}
          />
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[ALL, ...toOptions(SYSTEM_STATUS_LABELS)]}
          />
          <FilterSelect
            name="criticality"
            label="ความสำคัญ"
            value={query.criticality}
            options={[ALL, ...toOptions(SEVERITY_LABELS)]}
          />
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน"
            value={query.departmentId ?? ""}
            options={[{ value: "", label: "ทั้งหมด" }, ...departments]}
          />
        </ListFilterForm>
        <DataTable
          sort={{ by: query.sort, order: query.order }}
          sortable={{ name: "name", criticality: "criticality", status: "status" }}
          minWidth={900}
          emptyText="ไม่พบระบบตามเงื่อนไข"
          columns={[
            { key: "name", title: "ระบบ" },
            { key: "owner", title: "ผู้รับผิดชอบ", width: 170 },
            { key: "criticality", title: "ความสำคัญ", width: 110 },
            { key: "status", title: "สถานะ", width: 140 },
            { key: "incidents", title: "เหตุที่เปิดอยู่", width: 120, align: "right" },
          ]}
          rows={result.rows.map((system) => ({
            key: system.id,
            cells: {
              name: {
                text: system.name,
                href: `/infrastructure/systems/${system.id}`,
                sub: `${system.code} · ${SYSTEM_TYPE_LABELS[system.type]} · ${system.department.name}`,
              },
              owner: system.owner?.displayName ?? null,
              criticality: {
                tags: [
                  {
                    label: SEVERITY_LABELS[system.criticality],
                    color: SEVERITY_COLORS[system.criticality],
                  },
                ],
              },
              status: {
                tags: [
                  {
                    label: SYSTEM_STATUS_LABELS[system.status],
                    color: SYSTEM_STATUS_COLORS[system.status],
                  },
                ],
              },
              incidents: system._count.incidents,
            },
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/infrastructure/systems", params, page)}
        />
      </SectionCard>
    </>
  );
}
