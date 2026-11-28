import type { Metadata } from "next";
import { Button, Card, Col, Row, Statistic } from "antd";
import { DataTable, type DataColumn } from "@/components/common/DataTable";
import { FilterSelect } from "@/components/common/ListFilterForm";
import controls from "@/components/common/list-controls.module.css";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { requireAnyPagePermission } from "@/lib/auth/page-guard";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { singleValues, type SearchParams } from "@/lib/http/list-params";
import { WORKLOAD_PERMISSIONS } from "@/modules/personnel-workload/access";
import { listWorkloadPeriods } from "@/modules/personnel-workload/config-service";
import { RECORD_STATUS_COLORS, RECORD_STATUS_LABELS } from "@/modules/personnel-workload/labels";
import {
  getPeriodReport,
  getPersonReport,
  listReportPersonnel,
} from "@/modules/personnel-workload/report-service";
import type { WorkloadTotals } from "@/modules/personnel-workload/rules";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { dateText } from "@/modules/service-shared/present";
import { idParam } from "@/modules/service-shared/schemas";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายงานภาระงาน" };

function Totals({ totals }: { totals: WorkloadTotals }) {
  const stats = [
    { title: "ค่าภาระงานที่รับรองแล้ว", value: totals.verifiedScore },
    { title: "รายการที่รับรองแล้ว", value: totals.verifiedCount },
    { title: "ค่าภาระงานรอตรวจรับ", value: totals.pendingScore },
    { title: "รายการรอตรวจรับ", value: totals.pendingCount },
  ];

  return (
    <Row gutter={[12, 12]}>
      {stats.map((stat) => (
        <Col key={stat.title} xs={12} xl={6}>
          <Card size="small">
            <Statistic title={stat.title} value={String(stat.value)} />
          </Card>
        </Col>
      ))}
    </Row>
  );
}

const NUMBER = { width: 140, align: "right" as const };

const categoryColumns: DataColumn[] = [
  { key: "name", title: "ด้านภาระงาน" },
  { key: "score", title: "ค่าภาระงาน", ...NUMBER },
];

function Categories({ rows }: { rows: Array<{ categoryName: string; score: string }> }) {
  return (
    <SectionCard title="สรุปตามด้าน (รับรองแล้ว)">
      <DataTable
        minWidth={320}
        emptyText="ยังไม่มีภาระงานที่รับรองแล้ว"
        columns={categoryColumns}
        rows={rows.map((row) => ({
          key: row.categoryName,
          cells: { name: row.categoryName, score: row.score },
        }))}
      />
    </SectionCard>
  );
}

export default async function WorkloadReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const access = await requireAnyPagePermission(WORKLOAD_PERMISSIONS, "/workload/reports");
  const context = await loadWorkContext(access.id);
  const params = singleValues(await searchParams);
  const [periods, departments] = await Promise.all([
    listWorkloadPeriods({ status: { not: "DRAFT" } }),
    allDepartmentOptions(),
  ]);
  const periodId =
    idParam.parse(params.periodId) ??
    (periods.find((row) => row.status === "OPEN") ?? periods[0])?.id;
  const personnelId = idParam.parse(params.personnelId);
  const departmentId = idParam.parse(params.departmentId);

  if (!periodId) {
    return (
      <>
        <PageHeader title="รายงานภาระงาน" />
        <SectionCard>ยังไม่มีรอบประเมินที่เปิดใช้งาน</SectionCard>
      </>
    );
  }

  const people = await listReportPersonnel(periodId, context);
  const person = personnelId
    ? await loadOrNotFound(personnelId, () => getPersonReport(periodId, personnelId, context))
    : null;
  const overview = person
    ? null
    : await loadOrNotFound(periodId, () => getPeriodReport(periodId, context, { departmentId }));
  const period = (person ?? overview)!.period;

  return (
    <>
      <PageHeader
        title="รายงานภาระงาน"
        description={`${period.name} · ${dateText(period.startDate)} – ${dateText(period.endDate)} · ปีงบประมาณ ${period.fiscalYear}`}
      />
      <div className={styles.stack}>
        <SectionCard>
          <form method="get" action="/workload/reports" className={controls.filterBar}>
            <FilterSelect
              name="periodId"
              label="รอบประเมิน"
              value={periodId}
              options={periods.map((row) => ({ value: row.id, label: row.name }))}
            />
            <FilterSelect
              name="personnelId"
              label="บุคลากร"
              value={personnelId ?? ""}
              options={[
                { value: "", label: "ภาพรวมทุกคน" },
                ...people.map((row) => ({
                  value: row.id,
                  label: `${row.displayName} (${row.employeeCode})`,
                })),
              ]}
            />
            <FilterSelect
              name="departmentId"
              label="หน่วยงาน (ภาพรวม)"
              value={departmentId ?? ""}
              options={[{ value: "", label: "ทั้งหมด" }, ...departments]}
            />
            <Button type="primary" htmlType="submit">
              แสดงรายงาน
            </Button>
          </form>
          <span className={styles.hint}>นับเฉพาะบันทึกที่คุณมีสิทธิ์เห็น คะแนนรวมนับเฉพาะรายการที่รับรองแล้ว</span>
        </SectionCard>

        {person ? (
          <>
            <SectionCard title={`${person.person.displayName} (${person.person.employeeCode})`}>
              <Totals totals={person.summary} />
            </SectionCard>
            <Categories rows={person.summary.categories} />
            <SectionCard title="สรุปตามรายการ (รับรองแล้ว)">
              <DataTable
                minWidth={760}
                emptyText="ยังไม่มีภาระงานที่รับรองแล้ว"
                columns={[
                  { key: "item", title: "รายการ" },
                  { key: "count", title: "ครั้งที่บันทึก", ...NUMBER },
                  { key: "quantity", title: "ปริมาณรวม", width: 180, align: "right" },
                  { key: "score", title: "ค่าภาระงาน", ...NUMBER },
                ]}
                rows={person.summary.items.map((row) => ({
                  key: [row.categoryName, row.groupName, row.itemName, row.unitName].join("|"),
                  cells: {
                    item: { text: row.itemName, sub: `${row.categoryName} › ${row.groupName}` },
                    count: row.count,
                    quantity: `${row.quantity} ${row.unitName}`,
                    score: row.score,
                  },
                }))}
              />
            </SectionCard>
            <SectionCard title={`บันทึกในรอบนี้ (${person.records.length})`}>
              <DataTable
                minWidth={760}
                emptyText="ไม่มีบันทึกในรอบนี้"
                columns={[
                  { key: "record", title: "ภาระงาน" },
                  { key: "date", title: "วันที่ปฏิบัติ", width: 140 },
                  { key: "score", title: "ค่าภาระงาน", ...NUMBER },
                  { key: "status", title: "สถานะ", width: 140 },
                ]}
                rows={person.records.map((row) => ({
                  key: row.id,
                  cells: {
                    record: {
                      text: row.title,
                      href: `/workload/records/${row.id}`,
                      sub: row.itemName,
                    },
                    date: dateText(row.activityDate),
                    score: row.totalScore,
                    status: {
                      tags: [
                        {
                          label: RECORD_STATUS_LABELS[row.status],
                          color: RECORD_STATUS_COLORS[row.status],
                        },
                      ],
                    },
                  },
                }))}
              />
            </SectionCard>
          </>
        ) : overview ? (
          <>
            <Totals totals={overview.totals} />
            <Categories rows={overview.categories} />
            <SectionCard title={`สรุปรายบุคคล (${overview.people.length})`}>
              <DataTable
                minWidth={760}
                emptyText="ยังไม่มีภาระงานที่ส่งในรอบนี้"
                columns={[
                  { key: "person", title: "บุคลากร" },
                  { key: "verifiedCount", title: "รับรอง (รายการ)", ...NUMBER },
                  { key: "verifiedScore", title: "ค่าภาระงานรับรอง", width: 160, align: "right" },
                  { key: "pendingCount", title: "รอตรวจ (รายการ)", ...NUMBER },
                  { key: "pendingScore", title: "ค่าภาระงานรอตรวจ", width: 160, align: "right" },
                ]}
                rows={overview.people.map((row) => ({
                  key: row.personnelId,
                  cells: {
                    person: {
                      text: row.displayName,
                      href: `/workload/reports?periodId=${periodId}&personnelId=${row.personnelId}`,
                      sub: row.employeeCode,
                    },
                    verifiedCount: row.verifiedCount,
                    verifiedScore: row.verifiedScore,
                    pendingCount: row.pendingCount,
                    pendingScore: row.pendingScore,
                  },
                }))}
              />
            </SectionCard>
          </>
        ) : null}
      </div>
    </>
  );
}
