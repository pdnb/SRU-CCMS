/**
 * A report as data (ADR-0009 §6). The screen and the exported files are two
 * renderings of the same object. Safe for client and server.
 */
export type ColumnType = "text" | "number";

export interface ReportColumn {
  key: string;
  title: string;
  /** `number` values are decimal strings or numbers; dates are preformatted text. */
  type: ColumnType;
  /** Relative width in PDF output. */
  weight?: number;
  /** Sort by this row field instead of the displayed one (e.g. ISO date). */
  sortKey?: string;
}

export type ReportValue = string | number | null;

export type ReportRow = Record<string, ReportValue>;

export interface LabelledValue {
  label: string;
  value: string;
}

export interface ReportTable {
  key: string;
  title: string;
  /** The filters that produced the rows, as shown to the reader. */
  filters: LabelledValue[];
  columns: ReportColumn[];
  rows: ReportRow[];
  summary: LabelledValue[];
  generatedAt: Date;
}

export interface SortOrder {
  sort?: string;
  order: "asc" | "desc";
}

const blank = (value: ReportValue | undefined) => value === null || value === undefined;

/** Only columns of the report are sortable; blanks stay last in both directions. */
export function sortReportRows<T extends ReportRow>(
  rows: readonly T[],
  columns: readonly ReportColumn[],
  { sort, order }: SortOrder,
): T[] {
  const column = columns.find((candidate) => candidate.key === sort);
  if (!column) return [...rows];

  const field = column.sortKey ?? column.key;
  const direction = order === "asc" ? 1 : -1;

  return [...rows].sort((left, right) => {
    const [a, b] = [left[field], right[field]];
    if (blank(a) || blank(b)) return Number(blank(a)) - Number(blank(b));
    const result =
      column.type === "number"
        ? Number(a) - Number(b)
        : String(a).localeCompare(String(b), "th", { numeric: true });
    return result * direction;
  });
}
