import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Button, Col, Row, Tag } from "antd";
import { DataTable } from "@/components/common/DataTable";
import { FilterSelect } from "@/components/common/ListFilterForm";
import controls from "@/components/common/list-controls.module.css";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { isAppError } from "@/lib/errors/app-error";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { singleValues, type SearchParams } from "@/lib/http/list-params";
import { ASSET_STATUS_LABELS } from "@/modules/asset-management/labels";
import { Figures, Shares } from "@/modules/dashboard/components/Figures";
import { getExecutiveDashboard } from "@/modules/dashboard/executive-service";
import { KPI_STATUS_COLORS, KPI_STATUS_LABELS, ORGANIZATION_WIDE } from "@/modules/kpi/labels";
import { fiscalYearOptions } from "@/modules/project-budget/form-options";
import { ExportButtons } from "@/modules/reporting/components/ExportButtons";
import { parseReportFilters, type ReportFilters } from "@/modules/reporting/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { bahtText, dateText } from "@/modules/service-shared/present";
import { can, scopeFor, type WorkContext } from "@/modules/work-management/access";
import { TASK_STATUS_LABELS } from "@/modules/work-management/labels";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "แดชบอร์ดผู้บริหาร" };

const KPI_ROWS = 10;

async function load(query: Record<string, unknown>, context: WorkContext) {
  try {
    const filters: ReportFilters = parseReportFilters(query);
    return { filters, data: await getExecutiveDashboard(filters, context), error: null };
  } catch (error) {
    // Bad filters and out-of-scope choices are explained next to the form.
    if (isAppError(error) && [400, 403].includes(error.httpStatus)) {
      return { filters: null, data: null, error: error.message };
    }
    throw error;
  }
}

export default async function ExecutiveDashboardPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("reports.executive.view", "/reports/executive");
  const raw = await searchParams;
  const values = singleValues(raw);
  const [years, departments] = await Promise.all([fiscalYearOptions(), allDepartmentOptions()]);
  const defaultYear = (years.find((year) => year.isCurrent) ?? years[0])?.value;

  if (!defaultYear) {
    return (
      <>
        <PageHeader title="แดชบอร์ดผู้บริหาร" />
        <Alert type="info" showIcon message="ยังไม่ได้ตั้งค่าปีงบประมาณ" />
      </>
    );
  }

  const { filters, data, error } = await load(
    { fiscalYearId: raw.fiscalYearId ?? defaultYear, departmentId: raw.departmentId ?? "" },
    context,
  );
  const wide = scopeFor(context, "reports.executive.view") === "ALL";
  const choices = wide
    ? departments
    : departments.filter((option) => context.departmentIds.includes(option.value));

  return (
    <>
      <PageHeader
        title="แดชบอร์ดผู้บริหาร"
        description="ตัวเลขคำนวณจากระเบียนในระบบตามปีงบประมาณและสิทธิ์ของคุณ"
        extra={
          filters && can(context, "reports.export") ? (
            <ExportButtons reportKey="executive" filters={filters} />
          ) : null
        }
      />
      <div className={styles.stack}>
        <SectionCard>
          <form method="get" action="/reports/executive" className={controls.filterBar}>
            <FilterSelect
              name="fiscalYearId"
              label="ปีงบประมาณ"
              value={filters?.fiscalYearId ?? values.fiscalYearId ?? defaultYear}
              options={years}
            />
            <FilterSelect
              name="departmentId"
              label="หน่วยงาน (รวมหน่วยย่อย)"
              value={values.departmentId ?? ""}
              options={[{ value: "", label: wide ? "ทั้งองค์กร" : "ทุกหน่วยงานในขอบเขต" }, ...choices]}
            />
            <Button type="primary" htmlType="submit">
              แสดง
            </Button>
          </form>
          {data ? (
            <span className={styles.hint}>
              {data.labels.map((entry) => `${entry.label}: ${entry.value}`).join(" · ")} · ข้อมูล ณ{" "}
              {formatThaiDateTime(data.generatedAt)}
            </span>
          ) : null}
          {error ? <Alert type="error" showIcon message={error} /> : null}
        </SectionCard>

        {data ? (
          <>
            {data.tasks ? (
              <SectionCard title="งานและภารกิจ">
                <div className={styles.stack}>
                  <Figures
                    items={[
                      { title: "งานทั้งหมด", value: data.tasks.total },
                      { title: "เสร็จแล้ว", value: data.tasks.completed },
                      { title: "ยังไม่เสร็จ", value: data.tasks.open },
                      { title: "เกินกำหนด", value: data.tasks.overdue },
                      { title: "ยกเลิก", value: data.tasks.cancelled },
                    ]}
                  />
                  <Row gutter={[16, 16]}>
                    <Col xs={24} lg={8}>
                      <strong>สัดส่วนตามสถานะ</strong>
                      <Shares
                        total={data.tasks.total}
                        items={Object.entries(data.tasks.byStatus).map(([status, count]) => ({
                          label: TASK_STATUS_LABELS[status as keyof typeof TASK_STATUS_LABELS],
                          count,
                        }))}
                      />
                    </Col>
                    <Col xs={24} lg={8} className={styles.field}>
                      <strong>งานเกินกำหนด (สูงสุด 5 รายการ)</strong>
                      <RecordList
                        emptyText="ไม่มีงานเกินกำหนด"
                        entries={data.overdueTasks.map((task) => ({
                          id: task.id,
                          title: <Link href={`/work/tasks/${task.id}`}>{task.title}</Link>,
                          by: `${task.taskNo} · ${task.departmentName} · กำหนด ${dateText(task.dueDate)}`,
                        }))}
                      />
                    </Col>
                    <Col xs={24} lg={8} className={styles.field}>
                      <strong>ความเคลื่อนไหวล่าสุด</strong>
                      <RecordList
                        emptyText="ไม่มีความเคลื่อนไหว"
                        entries={data.recentActivity.map((entry) => ({
                          id: entry.id,
                          title: (
                            <>
                              <Link href={`/work/tasks/${entry.taskId}`}>{entry.taskNo}</Link>{" "}
                              <Tag>{TASK_STATUS_LABELS[entry.toStatus]}</Tag>
                            </>
                          ),
                          by: entry.actorName,
                          at: entry.at,
                        }))}
                      />
                    </Col>
                  </Row>
                </div>
              </SectionCard>
            ) : null}

            {data.tickets ? (
              <SectionCard title="บริการไอที">
                <Figures
                  items={[
                    { title: "เรื่องทั้งหมด", value: data.tickets.total },
                    { title: "แก้ไขแล้ว", value: data.tickets.resolved },
                    { title: "ยังไม่แก้ไข", value: data.tickets.open },
                    { title: "เกิน SLA", value: data.tickets.slaBreached },
                    { title: "ความพึงพอใจเฉลี่ย", value: data.tickets.satisfaction },
                  ]}
                />
              </SectionCard>
            ) : null}

            {data.maintenance ? (
              <SectionCard title="บำรุงรักษาเชิงป้องกัน (รอบที่ครบกำหนดในปีงบประมาณ)">
                <Figures
                  items={[
                    { title: "รอบทั้งหมด", value: data.maintenance.total },
                    { title: "เสร็จตามกำหนด", value: data.maintenance.onTime },
                    { title: "เสร็จล่าช้า", value: data.maintenance.late },
                    { title: "ข้ามรอบ", value: data.maintenance.skipped },
                    { title: "เกินกำหนด", value: data.maintenance.overdue },
                    { title: "ยังไม่ครบกำหนด", value: data.maintenance.notYetDue },
                  ]}
                />
              </SectionCard>
            ) : null}

            {data.budget ? (
              <SectionCard title="งบประมาณ (แผนที่เปิดใช้งานหรือปิดแล้ว)">
                <Figures
                  items={[
                    { title: "วงเงินรวม", value: bahtText(data.budget.total) },
                    { title: "จัดสรรแล้ว", value: bahtText(data.budget.allocated) },
                    { title: "เบิกจ่ายแล้ว", value: bahtText(data.budget.spent) },
                    { title: "เบิกจ่ายร้อยละของวงเงิน", value: `${data.budget.spentPercent}%` },
                  ]}
                />
              </SectionCard>
            ) : null}

            {data.workload ? (
              <SectionCard title="ภาระงานที่รับรองแล้ว">
                <Figures
                  items={[
                    { title: "ค่าภาระงาน", value: data.workload.verifiedScore },
                    { title: "รายการ", value: data.workload.verifiedCount },
                    { title: "บุคลากร", value: data.workload.personCount },
                  ]}
                />
              </SectionCard>
            ) : null}

            <Row gutter={[16, 16]}>
              {data.assets ? (
                <Col xs={24} lg={14}>
                  <SectionCard title={`ทรัพย์สินไอที ณ ปัจจุบัน (${data.assets.total})`}>
                    <Shares
                      total={data.assets.total}
                      items={Object.entries(data.assets.byStatus).map(([status, count]) => ({
                        label: ASSET_STATUS_LABELS[status as keyof typeof ASSET_STATUS_LABELS],
                        count,
                      }))}
                    />
                  </SectionCard>
                </Col>
              ) : null}
              {data.incidents ? (
                <Col xs={24} lg={10}>
                  <SectionCard title="เหตุขัดข้องในปีงบประมาณ">
                    <Figures
                      items={[
                        { title: "ทั้งหมด", value: data.incidents.total },
                        { title: "ยังไม่ปิด", value: data.incidents.open },
                      ]}
                    />
                  </SectionCard>
                </Col>
              ) : null}
            </Row>

            {data.kpi ? (
              <SectionCard
                title="ตัวชี้วัด (KPI)"
                extra={
                  <Link href={`/reports/kpi?fiscalYearId=${data.fiscalYear.id}`}>รายงาน KPI</Link>
                }
              >
                <div className={styles.stack}>
                  <Figures
                    items={[
                      { title: "ทั้งหมด", value: data.kpi.summary.total },
                      ...(["ACHIEVED", "NEAR", "MISSED", "NO_DATA"] as const).map((status) => ({
                        title: KPI_STATUS_LABELS[status],
                        value: data.kpi!.summary[status],
                      })),
                    ]}
                  />
                  <DataTable
                    minWidth={760}
                    emptyText="ยังไม่มีตัวชี้วัดในปีงบประมาณนี้"
                    columns={[
                      { key: "kpi", title: "ตัวชี้วัด" },
                      { key: "scope", title: "รอบ / หน่วยงาน", width: 220 },
                      { key: "target", title: "เป้าหมาย", width: 120, align: "right" },
                      { key: "actual", title: "ผล", width: 120, align: "right" },
                      { key: "status", title: "สถานะ", width: 130 },
                    ]}
                    rows={data.kpi.rows.slice(0, KPI_ROWS).map((row) => ({
                      key: row.targetId,
                      cells: {
                        kpi: {
                          text: row.definitionName,
                          href: `/kpi/targets/${row.targetId}`,
                          sub: row.definitionCode,
                        },
                        scope: {
                          text: row.periodName,
                          sub: row.departmentName ?? ORGANIZATION_WIDE,
                        },
                        target: row.targetValue,
                        actual: row.value,
                        status: {
                          tags: [
                            {
                              label: KPI_STATUS_LABELS[row.status],
                              color: KPI_STATUS_COLORS[row.status],
                            },
                          ],
                        },
                      },
                    }))}
                  />
                  {data.kpi.rows.length > KPI_ROWS ? (
                    <span className={styles.meta}>
                      แสดง {KPI_ROWS} จาก {data.kpi.rows.length} รายการ ดูทั้งหมดในรายงาน KPI
                    </span>
                  ) : null}
                </div>
              </SectionCard>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
