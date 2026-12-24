import { Col, Row, Statistic } from "antd";
import { LinkButton } from "@/components/common/LinkButton";
import { SectionCard } from "@/components/common/SectionCard";
import { can } from "@/modules/work-management/access";
import { getTaskDashboard } from "@/modules/work-management/dashboard-service";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

/** Work figures on the main dashboard, limited to what the user may see. */
export async function WorkSummaryCard({ userId }: { userId: string }) {
  const context = await loadWorkContext(userId);
  if (!can(context, "work.tasks.read")) return null;

  const data = await getTaskDashboard(context);
  const figures = [
    { title: "งานของฉันที่ยังไม่เสร็จ", value: data.myOpenCount },
    { title: "เกินกำหนด", value: data.overdueCount },
    { title: "รอฉันตรวจ", value: data.reviewQueue.length },
  ];

  return (
    <SectionCard
      title="งานและภารกิจ"
      extra={
        <LinkButton href="/work/dashboard" size="small">
          แดชบอร์ดงาน
        </LinkButton>
      }
    >
      <Row gutter={[12, 12]}>
        {figures.map((figure) => (
          <Col key={figure.title} xs={24} sm={8}>
            <Statistic title={figure.title} value={figure.value} />
          </Col>
        ))}
      </Row>
    </SectionCard>
  );
}
