import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { intervalText } from "@/modules/calendar/labels";
import { listSchedules } from "@/modules/calendar/maintenance-schedule-service";
import { scheduleListSchema } from "@/modules/calendar/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { dateText } from "@/modules/service-shared/present";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "บำรุงรักษาเชิงป้องกัน" };

export default async function MaintenanceSchedulesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("maintenance.schedules.read", "/maintenance/schedules");
  const params = await searchParams;
  const query = scheduleListSchema.parse(singleValues(params));
  const [result, departments] = await Promise.all([
    listSchedules(query, context),
    allDepartmentOptions(),
  ]);

  return (
    <>
      <PageHeader
        title="บำรุงรักษาเชิงป้องกัน"
        description="แผนตามรอบของทรัพย์สินและระบบ วันครบกำหนดคำนวณจากรอบของแผน"
        extra={
          can(context, "maintenance.schedules.manage") ? (
            <LinkButton href="/maintenance/schedules/new" type="primary">
              สร้างแผน
            </LinkButton>
          ) : null
        }
      />
      <SectionCard title={`แผนบำรุงรักษา (${result.total})`}>
        <ListFilterForm
          action="/maintenance/schedules"
          search={query.q}
          searchPlaceholder="เลขที่ ชื่อแผน ทรัพย์สิน หรือระบบ"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "scheduleNo", label: "เลขที่แผน" },
            { value: "title", label: "ชื่อแผน" },
            { value: "firstDueDate", label: "วันครบกำหนดแรก" },
          ]}
        >
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน (รวมหน่วยย่อย)"
            value={query.departmentId ?? ""}
            options={[{ value: "", label: "ทั้งหมด" }, ...departments]}
          />
        </ListFilterForm>
        <DataTable
          sort={{ by: query.sort, order: query.order }}
          sortable={{ schedule: "title" }}
          minWidth={980}
          emptyText="ไม่พบแผนบำรุงรักษา"
          columns={[
            { key: "schedule", title: "แผน" },
            { key: "target", title: "ทรัพย์สิน/ระบบ" },
            { key: "interval", title: "รอบ", width: 120 },
            { key: "next", title: "รอบถัดไปที่ยังไม่บันทึก", width: 200 },
            { key: "assignee", title: "ผู้รับผิดชอบ", width: 160 },
          ]}
          rows={result.rows.map((row) => ({
            key: row.id,
            cells: {
              schedule: {
                text: row.title,
                href: `/maintenance/schedules/${row.id}`,
                sub: row.scheduleNo,
              },
              target: { text: row.targetName, sub: row.departmentName },
              interval: intervalText(row.intervalValue, row.intervalUnit),
              next: {
                text: row.nextDueDate ? dateText(row.nextDueDate) : "สิ้นสุดแผนแล้ว",
                tags:
                  row.overdueCount > 0
                    ? [{ label: `ค้าง ${row.overdueCount} รอบ`, color: "red" }]
                    : undefined,
              },
              assignee: row.assigneeName,
            },
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/maintenance/schedules", params, page)}
        />
      </SectionCard>
    </>
  );
}
