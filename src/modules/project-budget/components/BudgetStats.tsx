import { Card, Col, Progress, Row, Statistic } from "antd";
import type { BudgetSummary } from "@/modules/project-budget/rules";
import { bahtText } from "@/modules/service-shared/present";

export function BudgetStats({ summary }: { summary: BudgetSummary }) {
  const stats = [
    { title: "วงเงินรวม", value: summary.total },
    { title: "จัดสรรแล้ว", value: summary.allocated },
    { title: "ยังไม่จัดสรร", value: summary.unallocated },
    { title: "เบิกจ่ายสุทธิ", value: summary.spent },
    { title: "คงเหลือจากที่จัดสรร", value: summary.remaining },
  ];

  return (
    <Row gutter={[12, 12]}>
      {stats.map((stat) => (
        <Col key={stat.title} xs={12} md={8} xl={6}>
          <Card size="small">
            <Statistic title={stat.title} value={bahtText(stat.value)} />
          </Card>
        </Col>
      ))}
      <Col xs={12} md={8} xl={6}>
        <Card size="small">
          <div>เบิกจ่ายเทียบวงเงิน</div>
          <Progress percent={summary.spentPercent} aria-label="ร้อยละการเบิกจ่าย" />
        </Card>
      </Col>
    </Row>
  );
}
