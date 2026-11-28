import type { Metadata } from "next";
import { Card, Col, Row, Statistic } from "antd";
import { DataTable } from "@/components/common/DataTable";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { assetReport } from "@/modules/asset-management/asset-query-service";
import { ASSET_STATUS_LABELS } from "@/modules/asset-management/labels";
import { bahtText, dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายงานทรัพย์สิน" };

export default async function AssetReportPage() {
  const { context } = await requireWorkPage("assets.registry.read", "/assets/reports");
  const report = await assetReport(context);

  const stats = [
    { title: "จำนวนทรัพย์สิน", value: String(report.total) },
    { title: "มูลค่าจัดซื้อรวม", value: bahtText(report.totalValue) },
    { title: "งานซ่อมบำรุงที่เสร็จ", value: String(report.maintenanceCompleted) },
    { title: "ค่าซ่อมบำรุงรวม", value: bahtText(report.maintenanceCost) },
  ];

  return (
    <>
      <PageHeader title="รายงานทรัพย์สิน" description="สรุปจากทรัพย์สินในขอบเขตข้อมูลของคุณ" />
      <div className={styles.stack}>
        <Row gutter={[12, 12]}>
          {stats.map((stat) => (
            <Col key={stat.title} xs={12} xl={6}>
              <Card size="small">
                <Statistic title={stat.title} value={stat.value} />
              </Card>
            </Col>
          ))}
        </Row>
        <SectionCard title="ตามสถานะ">
          <DataTable
            minWidth={320}
            columns={[
              { key: "name", title: "สถานะ" },
              { key: "count", title: "จำนวน", width: 120, align: "right" },
            ]}
            rows={report.byStatus.map((row) => ({
              key: row.status,
              cells: { name: ASSET_STATUS_LABELS[row.status], count: row.count },
            }))}
          />
        </SectionCard>
        <SectionCard title="ตามหมวดหมู่">
          <DataTable
            minWidth={320}
            columns={[
              { key: "name", title: "หมวดหมู่" },
              { key: "count", title: "จำนวน", width: 120, align: "right" },
            ]}
            rows={report.byCategory.map((row) => ({
              key: row.name,
              cells: { name: row.name, count: row.count },
            }))}
          />
        </SectionCard>
        <SectionCard title="ตามหน่วยงาน">
          <DataTable
            minWidth={480}
            columns={[
              { key: "name", title: "หน่วยงาน" },
              { key: "count", title: "จำนวน", width: 120, align: "right" },
              { key: "value", title: "มูลค่าจัดซื้อ", width: 200, align: "right" },
            ]}
            rows={report.byDepartment.map((row) => ({
              key: row.name,
              cells: { name: row.name, count: row.count, value: bahtText(row.value) },
            }))}
          />
        </SectionCard>
        <SectionCard title="สิ้นสุดการรับประกันภายใน 90 วัน (แสดงไม่เกิน 50 รายการ)">
          <DataTable
            minWidth={480}
            emptyText="ไม่มีรายการใกล้หมดประกัน"
            columns={[
              { key: "name", title: "ทรัพย์สิน" },
              { key: "date", title: "รับประกันถึง", width: 160 },
            ]}
            rows={report.warrantyExpiring.map((row) => ({
              key: row.id,
              cells: {
                name: { text: row.name, href: `/assets/registry/${row.id}`, sub: row.assetCode },
                date: dateText(row.warrantyEndDate),
              },
            }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
