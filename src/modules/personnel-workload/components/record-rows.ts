/** Table cells for record lists. */
import type { DataColumn, DataRow } from "@/components/common/DataTable";
import { RECORD_STATUS_COLORS, RECORD_STATUS_LABELS } from "@/modules/personnel-workload/labels";
import type { queryWorkloadRecords } from "@/modules/personnel-workload/query-service";
import { dateText } from "@/modules/service-shared/present";

type Row = Awaited<ReturnType<typeof queryWorkloadRecords>>["rows"][number];

export const RECORD_COLUMNS: DataColumn[] = [
  { key: "record", title: "ภาระงาน" },
  { key: "person", title: "บุคลากร / รอบ", width: 220 },
  { key: "date", title: "วันที่ปฏิบัติ", width: 130 },
  { key: "quantity", title: "ปริมาณ", width: 140, align: "right" },
  { key: "score", title: "ค่าภาระงาน", width: 120, align: "right" },
  { key: "status", title: "สถานะ", width: 130 },
];

export const toRecordRows = (rows: Row[]): DataRow[] =>
  rows.map((row) => ({
    key: row.id,
    cells: {
      record: { text: row.title, href: `/workload/records/${row.id}`, sub: row.itemName },
      person: { text: row.personName, sub: row.periodName },
      date: dateText(row.activityDate),
      quantity: `${row.quantity} ${row.unitName}`,
      score: row.totalScore,
      status: {
        tags: [
          { label: RECORD_STATUS_LABELS[row.status], color: RECORD_STATUS_COLORS[row.status] },
        ],
      },
    },
  }));
