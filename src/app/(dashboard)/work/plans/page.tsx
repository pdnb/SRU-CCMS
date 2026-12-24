import type { Metadata } from "next";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues } from "@/lib/http/list-params";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { fiscalYearLabel } from "@/modules/system/fiscal-year";
import { listFiscalYears } from "@/modules/system/fiscal-year-service";
import { can } from "@/modules/work-management/access";
import { toOptions } from "@/components/common/field-utils";
import { PlanTable } from "@/modules/work-management/components/work-tables";
import { WORK_PLAN_STATUS_LABELS } from "@/modules/work-management/labels";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { workPlanListQuerySchema } from "@/modules/work-management/schemas";
import { queryWorkPlans } from "@/modules/work-management/work-plan-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "แผนงาน" };

export default async function WorkPlansPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, context } = await requireWorkPage("work.plans.read", "/work/plans");
  const params = await searchParams;
  const query = workPlanListQuerySchema.parse(singleValues(params));
  const [result, departments, fiscalYears] = await Promise.all([
    queryWorkPlans(context, query),
    resolveScopeContext(access).then(listDepartmentOptions),
    listFiscalYears(),
  ]);

  return (
    <>
      <PageHeader
        title="แผนงาน"
        description="แผนงานรายปีงบประมาณและความคืบหน้าของโครงการในแผน"
        extra={
          can(context, "work.plans.manage") ? (
            <LinkButton href="/work/plans/new" type="primary">
              สร้างแผนงาน
            </LinkButton>
          ) : null
        }
      />

      <SectionCard title={`แผนงานทั้งหมด (${result.total})`}>
        <ListFilterForm
          action="/work/plans"
          search={query.q}
          searchPlaceholder="รหัสหรือชื่อแผนงาน"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "createdAt", label: "วันที่สร้าง" },
            { value: "code", label: "รหัส" },
            { value: "name", label: "ชื่อ" },
          ]}
        >
          <FilterSelect
            name="fiscalYearId"
            label="ปีงบประมาณ"
            value={query.fiscalYearId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...fiscalYears.map((row) => ({ value: row.id, label: fiscalYearLabel(row.year) })),
            ]}
          />
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[{ value: "ALL", label: "ทั้งหมด" }, ...toOptions(WORK_PLAN_STATUS_LABELS)]}
          />
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน"
            value={query.departmentId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...departments.map((row) => ({ value: row.id, label: row.name })),
            ]}
          />
        </ListFilterForm>
        <PlanTable sort={{ by: query.sort, order: query.order }} rows={result.rows} />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/work/plans", params, page)}
        />
      </SectionCard>
    </>
  );
}
