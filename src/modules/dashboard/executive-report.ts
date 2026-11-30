/** The dashboard figures as report rows, so exports show exactly the same numbers. */
import "server-only";
import { ASSET_STATUS_LABELS } from "@/modules/asset-management/labels";
import type { ExecutiveDashboard } from "@/modules/dashboard/executive-service";
import { KPI_STATUS_LABELS } from "@/modules/kpi/labels";
import type { ReportColumn, ReportRow } from "@/modules/reporting/model";

export const executiveColumns: ReportColumn[] = [
  { key: "section", title: "ด้าน", type: "text", weight: 2 },
  { key: "metric", title: "ตัวเลข", type: "text", weight: 3 },
  { key: "value", title: "ค่า", type: "text", weight: 1.5 },
];

type Metric = [metric: string, value: number | string | null];

function sections(data: ExecutiveDashboard): Array<[string, Metric[] | null]> {
  const { tasks, tickets, maintenance, incidents, assets, budget, workload, kpi } = data;

  return [
    [
      "งานและภารกิจ",
      tasks && [
        ["งานทั้งหมด", tasks.total],
        ["เสร็จแล้ว", tasks.completed],
        ["ยังไม่เสร็จ", tasks.open],
        ["เกินกำหนด", tasks.overdue],
        ["ยกเลิก", tasks.cancelled],
      ],
    ],
    [
      "บริการไอที",
      tickets && [
        ["เรื่องทั้งหมด", tickets.total],
        ["แก้ไขแล้ว", tickets.resolved],
        ["ยังไม่แก้ไข", tickets.open],
        ["เกิน SLA", tickets.slaBreached],
        ["ความพึงพอใจเฉลี่ย", tickets.satisfaction],
      ],
    ],
    [
      "บำรุงรักษาเชิงป้องกัน",
      maintenance && [
        ["รอบครบกำหนดในปีงบประมาณ", maintenance.total],
        ["เสร็จตามกำหนด", maintenance.onTime],
        ["เสร็จล่าช้า", maintenance.late],
        ["ข้ามรอบ", maintenance.skipped],
        ["เกินกำหนด", maintenance.overdue],
        ["ยังไม่ครบกำหนด", maintenance.notYetDue],
      ],
    ],
    [
      "เหตุขัดข้อง",
      incidents && [
        ["เหตุในปีงบประมาณ", incidents.total],
        ["ยังไม่ปิด", incidents.open],
      ],
    ],
    [
      "ทรัพย์สินไอที (ณ ปัจจุบัน)",
      assets && [
        ["ทั้งหมด", assets.total],
        ...Object.entries(assets.byStatus).map(([status, value]): Metric => [
          ASSET_STATUS_LABELS[status as keyof typeof ASSET_STATUS_LABELS],
          value,
        ]),
      ],
    ],
    [
      "งบประมาณ",
      budget && [
        ["จำนวนแผน", budget.planCount],
        ["วงเงินรวม", budget.total],
        ["จัดสรรแล้ว", budget.allocated],
        ["เบิกจ่ายแล้ว", budget.spent],
        ["คงเหลือจากที่จัดสรร", budget.remaining],
        ["เบิกจ่ายร้อยละของวงเงิน", budget.spentPercent],
      ],
    ],
    [
      "ภาระงาน",
      workload && [
        ["ค่าภาระงานที่รับรอง", workload.verifiedScore],
        ["รายการที่รับรอง", workload.verifiedCount],
        ["บุคลากรที่มีผลรับรอง", workload.personCount],
      ],
    ],
    [
      "ตัวชี้วัด (KPI)",
      kpi && [
        ["ตัวชี้วัดทั้งหมด", kpi.summary.total],
        ...(["ACHIEVED", "NEAR", "MISSED", "NO_DATA"] as const).map((status): Metric => [
          KPI_STATUS_LABELS[status],
          kpi.summary[status],
        ]),
      ],
    ],
  ];
}

export function executiveRows(data: ExecutiveDashboard): ReportRow[] {
  return sections(data).flatMap(([section, metrics]) =>
    (metrics ?? []).map(([metric, value]) => ({
      section,
      metric,
      value: value === null ? "—" : String(value),
    })),
  );
}
