import { LinkButton } from "@/components/common/LinkButton";
import type { Metadata } from "next";
import { Alert, Col, Row } from "antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requireAnyPagePermission } from "@/lib/auth/page-guard";
import { canRunReport, REPORT_KEYS, REPORTS } from "@/modules/reporting/definitions";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายงานและส่งออก" };

export default async function ReportCataloguePage() {
  const access = await requireAnyPagePermission(
    ["reports.operational.view", "kpi.reports.read"],
    "/reports",
  );
  const context = await loadWorkContext(access.id);
  const available = REPORT_KEYS.filter((key) => canRunReport(context, key));

  return (
    <>
      <PageHeader
        title="รายงานและส่งออก"
        description="ทุกรายงานกรองตามปีงบประมาณ และแสดงเฉพาะข้อมูลที่คุณมีสิทธิ์เห็น"
      />
      {available.length === 0 ? (
        <Alert type="info" showIcon title="ยังไม่มีรายงานที่คุณมีสิทธิ์ดู" />
      ) : (
        <Row gutter={[16, 16]}>
          {available.map((key) => (
            <Col key={key} xs={24} md={12} xl={8}>
              <SectionCard title={REPORTS[key].title}>
                <p>{REPORTS[key].description}</p>
                <LinkButton
                  href={key === "executive" ? "/reports/executive" : `/reports/${key}`}
                  aria-label={`เปิดรายงาน: ${REPORTS[key].title}`}
                >
                  เปิดรายงาน
                </LinkButton>
              </SectionCard>
            </Col>
          ))}
        </Row>
      )}
    </>
  );
}
