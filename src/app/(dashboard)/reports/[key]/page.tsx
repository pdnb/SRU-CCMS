import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Alert, Button, Card, Col, Descriptions, Row, Statistic } from "antd";
import { DataTable } from "@/components/common/DataTable";
import { FilterSelect } from "@/components/common/ListFilterForm";
import controls from "@/components/common/list-controls.module.css";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { requireAnyPagePermission } from "@/lib/auth/page-guard";
import { isAppError } from "@/lib/errors/app-error";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { listKpiPeriods } from "@/modules/kpi/config-service";
import { fiscalYearOptions } from "@/modules/project-budget/form-options";
import { ExportButtons } from "@/modules/reporting/components/ExportButtons";
import {
  canRunReport,
  isReportKey,
  REPORTS,
  type ReportKey,
} from "@/modules/reporting/definitions";
import { MAX_EXPORT_ROWS } from "@/modules/reporting/export/limits";
import { buildReport } from "@/modules/reporting/report-service";
import { parseReportFilters, type ReportFilters } from "@/modules/reporting/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { pageNumber, paginate } from "@/modules/service-shared/paginate";
import { can, type WorkContext } from "@/modules/work-management/access";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายงาน" };

const PAGE_SIZE = 50;

/** A bad filter is shown to the user; any other failure reaches the error page. */
async function load(key: ReportKey, query: Record<string, unknown>, context: WorkContext) {
  try {
    const filters: ReportFilters = parseReportFilters(query);
    return { filters, table: await buildReport(key, filters, context), error: null };
  } catch (error) {
    if (isAppError(error) && error.httpStatus === 400) {
      return { filters: null, table: null, error: error.message };
    }
    throw error;
  }
}

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { key } = await params;
  if (!isReportKey(key)) notFound();
  if (key === "executive") redirect("/reports/executive");

  const access = await requireAnyPagePermission(
    ["reports.operational.view", "kpi.reports.read"],
    `/reports/${key}`,
  );
  const context = await loadWorkContext(access.id);
  if (!canRunReport(context, key)) redirect("/forbidden");

  const raw = await searchParams;
  const years = await fiscalYearOptions();
  const defaultYear = (years.find((year) => year.isCurrent) ?? years[0])?.value;
  if (!defaultYear) {
    return (
      <>
        <PageHeader title={REPORTS[key].title} />
        <Alert type="info" showIcon message="ยังไม่ได้ตั้งค่าปีงบประมาณ" />
      </>
    );
  }
  const values = singleValues(raw);
  // The raw query is parsed so that repeated or malformed filters are reported.
  const { filters, table, error } = await load(
    key,
    { ...raw, fiscalYearId: raw.fiscalYearId ?? defaultYear },
    context,
  );
  const fiscalYearId = filters?.fiscalYearId ?? values.fiscalYearId ?? defaultYear;
  const [departments, periods] = await Promise.all([
    allDepartmentOptions(),
    REPORTS[key].periods && filters ? listKpiPeriods(filters.fiscalYearId) : Promise.resolve([]),
  ]);
  const page = table ? paginate(table.rows, pageNumber(values.page), PAGE_SIZE) : null;
  const { statuses } = REPORTS[key];

  return (
    <>
      <PageHeader
        title={REPORTS[key].title}
        description={REPORTS[key].description}
        extra={
          <Link href="/reports">
            <Button>รายงานทั้งหมด</Button>
          </Link>
        }
      />
      <div className={styles.stack}>
        <SectionCard>
          <form method="get" action={`/reports/${key}`} className={controls.filterBar}>
            <FilterSelect
              name="fiscalYearId"
              label="ปีงบประมาณ"
              value={fiscalYearId}
              options={years}
            />
            <FilterSelect
              name="departmentId"
              label="หน่วยงาน (รวมหน่วยย่อย)"
              value={values.departmentId ?? ""}
              options={[{ value: "", label: "ทุกหน่วยงานที่มีสิทธิ์เห็น" }, ...departments]}
            />
            {REPORTS[key].periods ? (
              <FilterSelect
                name="periodId"
                label="รอบ KPI"
                value={values.periodId ?? ""}
                options={[
                  { value: "", label: "ทุกรอบ" },
                  ...periods
                    .filter((period) => period.status !== "DRAFT")
                    .map((period) => ({ value: period.id, label: period.name })),
                ]}
              />
            ) : null}
            {statuses ? (
              <FilterSelect
                name="status"
                label="สถานะ"
                value={values.status ?? ""}
                options={[{ value: "", label: "ทั้งหมด" }, ...statuses]}
              />
            ) : null}
            {table ? (
              <FilterSelect
                name="sort"
                label="เรียงตาม"
                value={values.sort ?? ""}
                options={[
                  { value: "", label: "ลำดับปกติ" },
                  ...table.columns.map((column) => ({ value: column.key, label: column.title })),
                ]}
              />
            ) : null}
            <FilterSelect
              name="order"
              label="ลำดับ"
              value={values.order ?? "asc"}
              options={[
                { value: "asc", label: "น้อยไปมาก (ก–ฮ)" },
                { value: "desc", label: "มากไปน้อย (ฮ–ก)" },
              ]}
            />
            <Button type="primary" htmlType="submit">
              แสดงรายงาน
            </Button>
          </form>
          {error ? <Alert type="error" showIcon message={error} /> : null}
        </SectionCard>

        {table && page && filters ? (
          <>
            <SectionCard
              title="ตัวกรองที่ใช้กับรายงานนี้"
              extra={
                can(context, "reports.export") && table.rows.length <= MAX_EXPORT_ROWS ? (
                  <ExportButtons reportKey={key} filters={filters} />
                ) : null
              }
            >
              <Descriptions
                column={{ xs: 1, md: 2 }}
                items={table.filters.map((entry) => ({
                  key: entry.label,
                  label: entry.label,
                  children: entry.value,
                }))}
              />
              {table.rows.length > MAX_EXPORT_ROWS ? (
                <Alert
                  type="warning"
                  showIcon
                  message={`รายงานมี ${table.rows.length} แถว เกินขีดจำกัดการดาวน์โหลด ${MAX_EXPORT_ROWS} แถว กรุณากรองข้อมูลเพิ่ม`}
                />
              ) : (
                <span className={styles.hint}>ไฟล์ที่ดาวน์โหลดมีทุกแถวตามตัวกรองและลำดับข้างต้น</span>
              )}
            </SectionCard>
            <Row gutter={[12, 12]}>
              {table.summary.map((entry) => (
                <Col key={entry.label} xs={12} md={8} xl={4}>
                  <Card size="small">
                    <Statistic title={entry.label} value={entry.value} />
                  </Card>
                </Col>
              ))}
            </Row>
            <SectionCard title={`ข้อมูล (${table.rows.length} แถว)`}>
              <DataTable
                minWidth={Math.max(720, table.columns.length * 130)}
                emptyText="ไม่มีข้อมูลตามตัวกรองที่เลือก"
                columns={table.columns.map((column) => ({
                  key: column.key,
                  title: column.title,
                  align: column.type === "number" ? ("right" as const) : undefined,
                }))}
                rows={page.rows.map((row, index) => ({
                  key: String((page.page - 1) * PAGE_SIZE + index),
                  cells: Object.fromEntries(
                    table.columns.map((column) => [column.key, row[column.key] ?? null]),
                  ),
                }))}
              />
              <PaginationLinks
                page={page.page}
                totalPages={page.totalPages}
                buildHref={(target) => pageHref(`/reports/${key}`, raw, target)}
              />
            </SectionCard>
          </>
        ) : null}
      </div>
    </>
  );
}
