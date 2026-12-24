import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions } from "@/components/common/field-utils";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { fiscalYearOptions } from "@/modules/project-budget/form-options";
import {
  BUDGET_PLAN_STATUS_COLORS,
  BUDGET_PLAN_STATUS_LABELS,
  FUNDING_SOURCE_LABELS,
} from "@/modules/project-budget/labels";
import { queryBudgetPlans } from "@/modules/project-budget/query-service";
import { budgetPlanListQuerySchema } from "@/modules/project-budget/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { bahtText } from "@/modules/service-shared/present";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "แผนงบประมาณ" };

const ALL = { value: "ALL", label: "ทั้งหมด" };
const ANY = { value: "", label: "ทั้งหมด" };

export default async function BudgetPlansPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("budget.plans.read", "/budget/plans");
  const params = await searchParams;
  const query = budgetPlanListQuerySchema.parse(singleValues(params));
  const [result, years, departments] = await Promise.all([
    queryBudgetPlans(context, query),
    fiscalYearOptions(),
    allDepartmentOptions(),
  ]);

  return (
    <>
      <PageHeader
        title="แผนงบประมาณ"
        description="แผนงบตามปีงบประมาณ หน่วยงาน และแหล่งเงิน พร้อมยอดคงเหลือ"
        extra={
          can(context, "budget.plans.manage") ? (
            <LinkButton href="/budget/plans/new" type="primary">
              สร้างแผนงบประมาณ
            </LinkButton>
          ) : null
        }
      />
      <SectionCard title={`แผนงบประมาณ (${result.total})`}>
        <ListFilterForm
          action="/budget/plans"
          search={query.q}
          searchPlaceholder="รหัสหรือชื่อแผน"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "createdAt", label: "วันที่สร้าง" },
            { value: "code", label: "รหัส" },
            { value: "name", label: "ชื่อ" },
            { value: "totalAmount", label: "วงเงิน" },
          ]}
        >
          <FilterSelect
            name="fiscalYearId"
            label="ปีงบประมาณ"
            value={query.fiscalYearId ?? ""}
            options={[ANY, ...years]}
          />
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน"
            value={query.departmentId ?? ""}
            options={[ANY, ...departments]}
          />
          <FilterSelect
            name="fundingSource"
            label="แหล่งเงิน"
            value={query.fundingSource}
            options={[ALL, ...toOptions(FUNDING_SOURCE_LABELS)]}
          />
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[ALL, ...toOptions(BUDGET_PLAN_STATUS_LABELS)]}
          />
        </ListFilterForm>
        <DataTable
          sort={{ by: query.sort, order: query.order }}
          sortable={{ plan: "name", total: "totalAmount" }}
          minWidth={960}
          emptyText="ไม่พบแผนงบประมาณ"
          columns={[
            { key: "plan", title: "แผน" },
            { key: "source", title: "ปี / แหล่งเงิน", width: 200 },
            { key: "total", title: "วงเงิน", width: 150, align: "right" },
            { key: "spent", title: "เบิกจ่าย", width: 150, align: "right" },
            { key: "remaining", title: "คงเหลือจากที่จัดสรร", width: 170, align: "right" },
            { key: "status", title: "สถานะ", width: 110 },
          ]}
          rows={result.rows.map((row) => ({
            key: row.id,
            cells: {
              plan: {
                text: row.name,
                href: `/budget/plans/${row.id}`,
                sub: `${row.code} · ${row.departmentName}`,
              },
              source: {
                text: String(row.fiscalYear),
                sub: FUNDING_SOURCE_LABELS[row.fundingSource],
              },
              total: bahtText(row.summary.total),
              spent: bahtText(row.summary.spent),
              remaining: bahtText(row.summary.remaining),
              status: {
                tags: [
                  {
                    label: BUDGET_PLAN_STATUS_LABELS[row.status],
                    color: BUDGET_PLAN_STATUS_COLORS[row.status],
                  },
                ],
              },
            },
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/budget/plans", params, page)}
        />
      </SectionCard>
    </>
  );
}
