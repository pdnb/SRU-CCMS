import { Progress } from "antd";
import { StatBar } from "@/components/common/StatBar";
import type { BudgetSummary } from "@/modules/project-budget/rules";
import { bahtText } from "@/modules/service-shared/present";

export function BudgetStats({ summary }: { summary: BudgetSummary }) {
  return (
    <StatBar
      items={[
        { title: "วงเงินรวม", value: bahtText(summary.total) },
        { title: "จัดสรรแล้ว", value: bahtText(summary.allocated) },
        { title: "ยังไม่จัดสรร", value: bahtText(summary.unallocated) },
        { title: "เบิกจ่ายสุทธิ", value: bahtText(summary.spent) },
        { title: "คงเหลือจากที่จัดสรร", value: bahtText(summary.remaining) },
      ]}
    >
      <div>
        <div>เบิกจ่ายเทียบวงเงิน</div>
        <Progress status="normal" percent={summary.spentPercent} aria-label="ร้อยละการเบิกจ่าย" />
      </div>
    </StatBar>
  );
}
