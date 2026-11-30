/**
 * Excel rendering. Every text cell is typed as a string, so user text beginning
 * with "=" is never evaluated as a formula.
 */
import writeXlsxFile, { type Cell, type Row } from "write-excel-file/node";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { appConfig } from "@/config/app";
import { printable } from "@/modules/reporting/export/sanitize";
import type { ReportColumn, ReportTable, ReportValue } from "@/modules/reporting/model";

const HEADER_FILL = "#E8EEF7";

const text = (value: string, style: Partial<Extract<Cell, object>> = {}): Cell => ({
  ...style,
  type: String,
  value: printable(value),
});

function cell(column: ReportColumn, value: ReportValue | undefined): Cell {
  if (value === null || value === undefined) return null;
  if (column.type !== "number") return text(String(value), { wrap: true, alignVertical: "top" });

  return {
    type: Number,
    value: Number(value),
    format: String(value).includes(".") ? "#,##0.00" : "#,##0",
    alignVertical: "top",
  };
}

export async function renderXlsx(table: ReportTable): Promise<Buffer> {
  const pairs = (entries: ReportTable["summary"]): Row[] =>
    entries.map((entry) => [text(entry.label, { fontWeight: "bold" }), text(entry.value)]);

  const data: Row[] = [
    [text(table.title, { fontWeight: "bold", fontSize: 14 })],
    [
      text(
        `${appConfig.organizationTh} · ${appConfig.name} · ข้อมูล ณ ${formatThaiDateTime(table.generatedAt)}`,
      ),
    ],
    ...pairs(table.filters),
    [],
    table.columns.map((column) =>
      text(column.title, { fontWeight: "bold", backgroundColor: HEADER_FILL }),
    ),
    ...table.rows.map((row) => table.columns.map((column) => cell(column, row[column.key]))),
    [],
    ...pairs(table.summary),
  ];

  return writeXlsxFile(data, {
    sheet: "รายงาน",
    columns: table.columns.map((column) => ({ width: Math.round((column.weight ?? 1) * 14) })),
  }).toBuffer();
}
