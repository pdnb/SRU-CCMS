import type { Metadata } from "next";
import { Button } from "antd";
import { DataTable } from "@/components/common/DataTable";
import { FilterSelect } from "@/components/common/ListFilterForm";
import controls from "@/components/common/list-controls.module.css";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { singleValues, type SearchParams } from "@/lib/http/list-params";
import { BudgetStats } from "@/modules/project-budget/components/BudgetStats";
import { fiscalYearOptions } from "@/modules/project-budget/form-options";
import { FUNDING_SOURCE_LABELS } from "@/modules/project-budget/labels";
import { getBudgetReport } from "@/modules/project-budget/query-service";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { bahtText } from "@/modules/service-shared/present";
import { idParam } from "@/modules/service-shared/schemas";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "สรุปงบประมาณ" };

const amountColumns = [
  { key: "allocated", title: "จัดสรร", width: 170, align: "right" as const },
  { key: "spent", title: "เบิกจ่าย", width: 170, align: "right" as const },
  { key: "remaining", title: "คงเหลือ", width: 170, align: "right" as const },
];

const amountCells = (row: { allocated: string; spent: string; remaining: string }) => ({
  allocated: bahtText(row.allocated),
  spent: bahtText(row.spent),
  remaining: bahtText(row.remaining),
});

export default async function BudgetReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("budget.plans.read", "/budget/reports");
  const params = singleValues(await searchParams);
  const [years, departments] = await Promise.all([fiscalYearOptions(), allDepartmentOptions()]);
  const fiscalYearId =
    idParam.parse(params.fiscalYearId) ?? (years.find((year) => year.isCurrent) ?? years[0])?.value;
  const departmentId = idParam.parse(params.departmentId);
  const report = fiscalYearId
    ? await getBudgetReport(fiscalYearId, context, { departmentId })
    : null;

  return (
    <>
      <PageHeader
        title="สรุปงบประมาณ"
        description="นับเฉพาะแผนที่ใช้งานหรือปิดแล้ว ในหน่วยงานตามขอบเขตข้อมูลของคุณ"
      />
      <div className={styles.stack}>
        <SectionCard>
          <form method="get" action="/budget/reports" className={controls.filterBar}>
            <FilterSelect
              name="fiscalYearId"
              label="ปีงบประมาณ"
              value={fiscalYearId ?? ""}
              options={years}
            />
            <FilterSelect
              name="departmentId"
              label="หน่วยงาน"
              value={departmentId ?? ""}
              options={[{ value: "", label: "ทั้งหมด" }, ...departments]}
            />
            <Button type="primary" htmlType="submit">
              แสดงรายงาน
            </Button>
          </form>
        </SectionCard>

        {report ? (
          <>
            <BudgetStats summary={report.totals} />
            <SectionCard title={`ตามแหล่งเงิน (${report.planCount} แผน)`}>
              <DataTable
                minWidth={800}
                emptyText="ยังไม่มีแผนที่ใช้งานในปีที่เลือก"
                columns={[
                  { key: "name", title: "แหล่งเงิน" },
                  { key: "total", title: "วงเงิน", width: 170, align: "right" },
                  ...amountColumns,
                ]}
                rows={report.bySource.map((row) => ({
                  key: row.fundingSource,
                  cells: {
                    name: FUNDING_SOURCE_LABELS[row.fundingSource],
                    total: bahtText(row.total),
                    ...amountCells(row),
                  },
                }))}
              />
            </SectionCard>
            <SectionCard title="ตามหมวดรายจ่าย">
              <DataTable
                minWidth={640}
                emptyText="ยังไม่มีการจัดสรร"
                columns={[{ key: "name", title: "หมวดรายจ่าย" }, ...amountColumns]}
                rows={report.byCategory.map((row) => ({
                  key: row.id,
                  cells: { name: row.name, ...amountCells(row) },
                }))}
              />
            </SectionCard>
            <SectionCard title="ตามโครงการ">
              <DataTable
                minWidth={640}
                emptyText="ยังไม่มีงบที่ผูกกับโครงการ"
                columns={[{ key: "name", title: "โครงการ" }, ...amountColumns]}
                rows={report.byProject.map((row) => ({
                  key: row.id,
                  cells: {
                    name: { text: row.name, href: `/work/projects/${row.id}`, sub: row.code },
                    ...amountCells(row),
                  },
                }))}
              />
            </SectionCard>
          </>
        ) : (
          <SectionCard>ยังไม่มีปีงบประมาณ</SectionCard>
        )}
      </div>
    </>
  );
}
