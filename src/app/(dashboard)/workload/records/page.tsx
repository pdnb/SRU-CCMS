import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions } from "@/components/common/field-utils";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { requireAnyPagePermission } from "@/lib/auth/page-guard";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { WORKLOAD_PERMISSIONS } from "@/modules/personnel-workload/access";
import { RECORD_COLUMNS, toRecordRows } from "@/modules/personnel-workload/components/record-rows";
import { listWorkloadPeriods } from "@/modules/personnel-workload/config-service";
import { RECORD_STATUS_LABELS } from "@/modules/personnel-workload/labels";
import { queryWorkloadRecords } from "@/modules/personnel-workload/query-service";
import { recordListQuerySchema } from "@/modules/personnel-workload/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { can } from "@/modules/work-management/access";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ภาระงานบุคลากร" };

const ANY = { value: "", label: "ทั้งหมด" };

export default async function WorkloadRecordsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const access = await requireAnyPagePermission(WORKLOAD_PERMISSIONS, "/workload/records");
  const context = await loadWorkContext(access.id);
  const params = await searchParams;
  const query = recordListQuerySchema.parse(singleValues(params));
  const [result, periods, departments] = await Promise.all([
    queryWorkloadRecords(context, query),
    listWorkloadPeriods({ status: { not: "DRAFT" } }),
    allDepartmentOptions(),
  ]);
  const seesOthers =
    can(context, "workload.records.read") || can(context, "workload.records.verify");

  return (
    <>
      <PageHeader
        title="ภาระงานบุคลากร"
        description={seesOthers ? "บันทึกภาระงานของคุณและของบุคลากรในขอบเขตข้อมูล" : "บันทึกภาระงานของคุณ"}
        extra={
          can(context, "workload.records.record") && context.personnelId ? (
            <LinkButton href="/workload/records/new" type="primary">
              บันทึกภาระงาน
            </LinkButton>
          ) : null
        }
      />
      <SectionCard title={`บันทึกภาระงาน (${result.total})`}>
        <ListFilterForm
          action="/workload/records"
          search={query.q}
          searchPlaceholder="ชื่องาน รายการ หรือบุคลากร"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "activityDate", label: "วันที่ปฏิบัติ" },
            { value: "createdAt", label: "วันที่บันทึก" },
            { value: "title", label: "ชื่องาน" },
            { value: "totalScore", label: "ค่าภาระงาน" },
          ]}
        >
          <FilterSelect
            name="periodId"
            label="รอบประเมิน"
            value={query.periodId ?? ""}
            options={[ANY, ...periods.map((row) => ({ value: row.id, label: row.name }))]}
          />
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[{ value: "ALL", label: "ทั้งหมด" }, ...toOptions(RECORD_STATUS_LABELS)]}
          />
          {seesOthers ? (
            <>
              <FilterSelect
                name="departmentId"
                label="หน่วยงาน"
                value={query.departmentId ?? ""}
                options={[ANY, ...departments]}
              />
              <FilterSelect
                name="mine"
                label="เจ้าของ"
                value={query.mine ?? ""}
                options={[ANY, { value: "1", label: "ของฉัน" }]}
              />
            </>
          ) : null}
        </ListFilterForm>
        <DataTable
          minWidth={980}
          emptyText="ไม่พบบันทึกภาระงาน"
          sort={{ by: query.sort, order: query.order }}
          sortable={{ record: "title", date: "activityDate", score: "totalScore" }}
          columns={RECORD_COLUMNS}
          rows={toRecordRows(result.rows)}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/workload/records", params, page)}
        />
      </SectionCard>
    </>
  );
}
