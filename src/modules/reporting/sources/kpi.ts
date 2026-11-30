import "server-only";
import { formatThaiDate } from "@/lib/datetime/format";
import { BASIS_LABELS, KPI_STATUS_LABELS, ORGANIZATION_WIDE } from "@/modules/kpi/labels";
import type { KpiResultRow } from "@/modules/kpi/evaluation";
import type { ReportColumn, ReportRow } from "@/modules/reporting/model";

export const kpiColumns: ReportColumn[] = [
  { key: "category", title: "หมวด", type: "text", weight: 1.2 },
  { key: "code", title: "รหัส", type: "text", weight: 1.2 },
  { key: "name", title: "ตัวชี้วัด", type: "text", weight: 2.6 },
  { key: "period", title: "รอบ", type: "text", weight: 1.4, sortKey: "periodKey" },
  { key: "department", title: "หน่วยงาน", type: "text", weight: 1.4 },
  { key: "unit", title: "หน่วยนับ", type: "text", weight: 0.9 },
  { key: "targetValue", title: "เป้าหมาย", type: "number" },
  { key: "actualValue", title: "ผล", type: "number" },
  { key: "percent", title: "บรรลุ (%)", type: "number", weight: 0.9 },
  { key: "status", title: "สถานะ", type: "text", weight: 1.1 },
  { key: "basis", title: "ที่มาของค่า", type: "text", weight: 1.4 },
];

export function kpiRow(row: KpiResultRow): ReportRow {
  return {
    category: row.categoryName,
    code: row.definitionCode,
    name: row.definitionName,
    period: row.periodName,
    periodKey: `${formatThaiDate(row.periodStart)} ${row.periodStart.toISOString()}`,
    department: row.departmentName ?? ORGANIZATION_WIDE,
    unit: row.unitName,
    targetValue: row.targetValue,
    actualValue: row.value,
    percent: row.achievementPercent,
    status: KPI_STATUS_LABELS[row.status],
    basis: BASIS_LABELS[row.basis],
  };
}
