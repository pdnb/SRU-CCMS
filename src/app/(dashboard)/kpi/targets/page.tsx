import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Button } from "antd";
import { DataTable } from "@/components/common/DataTable";
import { FilterSelect } from "@/components/common/ListFilterForm";
import controls from "@/components/common/list-controls.module.css";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { listKpiPeriods } from "@/modules/kpi/config-service";
import {
  BASIS_LABELS,
  KPI_STATUS_COLORS,
  KPI_STATUS_LABELS,
  ORGANIZATION_WIDE,
} from "@/modules/kpi/labels";
import { listKpiResults } from "@/modules/kpi/query-service";
import { kpiListSchema } from "@/modules/kpi/schemas";
import { fiscalYearOptions } from "@/modules/project-budget/form-options";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { pageNumber, paginate } from "@/modules/service-shared/paginate";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ตัวชี้วัด (KPI)" };

const SORTS = [
  { value: "category", label: "หมวดและรหัส" },
  { value: "name", label: "ชื่อตัวชี้วัด" },
  { value: "status", label: "สถานะ" },
];

export default async function KpiTargetsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("kpi.reports.read", "/kpi/targets");
  const params = await searchParams;
  const values = singleValues(params);
  const query = kpiListSchema.parse(values);
  const years = await fiscalYearOptions();
  const fiscalYearId =
    query.fiscalYearId ?? (years.find((year) => year.isCurrent) ?? years[0])?.value;

  if (!fiscalYearId) {
    return (
      <>
        <PageHeader title="ตัวชี้วัด (KPI)" />
        <Alert type="info" showIcon message="ยังไม่ได้ตั้งค่าปีงบประมาณ" />
      </>
    );
  }

  const q = (values.q ?? "").trim().toLocaleLowerCase("th");
  const sort = SORTS.some((option) => option.value === values.sort) ? values.sort! : "category";
  const order = values.order === "desc" ? "desc" : "asc";
  const manages = can(context, "kpi.targets.manage");
  const [rows, periods, departments] = await Promise.all([
    // Managers also see targets of periods that are not open yet.
    listKpiResults(
      {
        fiscalYearId,
        periodId: query.periodId,
        departmentId: query.departmentId,
        includeDraft: manages,
      },
      context,
    ),
    listKpiPeriods(fiscalYearId),
    allDepartmentOptions(),
  ]);
  const matching = rows.filter(
    (row) =>
      !q || `${row.definitionCode} ${row.definitionName}`.toLocaleLowerCase("th").includes(q),
  );
  if (sort !== "category") {
    matching.sort((a, b) =>
      sort === "name"
        ? a.definitionName.localeCompare(b.definitionName, "th")
        : KPI_STATUS_LABELS[a.status].localeCompare(KPI_STATUS_LABELS[b.status], "th"),
    );
  }
  if (order === "desc") matching.reverse();
  const result = paginate(matching, pageNumber(values.page));

  return (
    <>
      <PageHeader
        title="ตัวชี้วัด (KPI)"
        description="ค่าที่ยืนยันแล้วถูกตรึงไว้ ค่าอัตโนมัติที่ยังไม่ยืนยันคำนวณจากข้อมูลล่าสุด"
        extra={
          manages ? (
            <Link href="/kpi/targets/new">
              <Button type="primary">กำหนดค่าเป้าหมาย</Button>
            </Link>
          ) : null
        }
      />
      <SectionCard title={`ค่าเป้าหมายและผล (${result.total})`}>
        <form method="get" action="/kpi/targets" className={controls.filterBar}>
          <div className={controls.filterField}>
            <label htmlFor="q" className={controls.filterLabel}>
              ค้นหา
            </label>
            <input id="q" name="q" className={controls.filterInput} defaultValue={values.q} />
          </div>
          <FilterSelect
            name="fiscalYearId"
            label="ปีงบประมาณ"
            value={fiscalYearId}
            options={years}
          />
          <FilterSelect
            name="periodId"
            label="รอบรายงาน"
            value={query.periodId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...periods.map((row) => ({ value: row.id, label: row.name })),
            ]}
          />
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน (รวมหน่วยย่อย)"
            value={query.departmentId ?? ""}
            options={[{ value: "", label: "ทั้งหมด" }, ...departments]}
          />
          <FilterSelect name="sort" label="เรียงตาม" value={sort} options={SORTS} />
          <FilterSelect
            name="order"
            label="ลำดับ"
            value={order}
            options={[
              { value: "asc", label: "น้อยไปมาก (ก–ฮ)" },
              { value: "desc", label: "มากไปน้อย (ฮ–ก)" },
            ]}
          />
          <Button type="primary" htmlType="submit">
            ค้นหา
          </Button>
        </form>
        <DataTable
          minWidth={1040}
          emptyText="ไม่พบค่าเป้าหมาย KPI"
          columns={[
            { key: "kpi", title: "ตัวชี้วัด" },
            { key: "period", title: "รอบ / หน่วยงาน", width: 200 },
            { key: "target", title: "เป้าหมาย", width: 130, align: "right" },
            { key: "actual", title: "ผล", width: 190, align: "right" },
            { key: "status", title: "สถานะ", width: 150 },
          ]}
          rows={result.rows.map((row) => ({
            key: row.targetId,
            cells: {
              kpi: {
                text: row.definitionName,
                href: `/kpi/targets/${row.targetId}`,
                sub: `${row.definitionCode} · ${row.categoryName}`,
              },
              period: { text: row.periodName, sub: row.departmentName ?? ORGANIZATION_WIDE },
              target: `${row.targetValue} ${row.unitName}`,
              actual: {
                text: row.value === null ? "—" : `${row.value} ${row.unitName}`,
                sub: BASIS_LABELS[row.basis],
              },
              status: {
                tags: [
                  { label: KPI_STATUS_LABELS[row.status], color: KPI_STATUS_COLORS[row.status] },
                ],
              },
            },
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/kpi/targets", params, page)}
        />
      </SectionCard>
    </>
  );
}
