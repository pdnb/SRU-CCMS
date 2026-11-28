"use client";

/**
 * Table fed with plain, serialisable cells so Server Components can build rows
 * (dates and money already formatted) without a client component per entity.
 */
import Link from "next/link";
import { Table, Tag } from "antd";
import styles from "./records.module.css";

export interface TagCell {
  label: string;
  color?: string;
}

export type Cell =
  string | number | null | { text?: string; href?: string; sub?: string; tags?: TagCell[] };

export interface DataColumn {
  key: string;
  title: string;
  width?: number;
  align?: "right";
}

export interface DataRow {
  key: string;
  cells: Record<string, Cell>;
}

function renderCell(cell: Cell | undefined) {
  if (cell === null || cell === undefined || cell === "") return "—";
  if (typeof cell !== "object") return cell;

  return (
    <div>
      {cell.href ? (
        <Link href={cell.href}>
          <strong>{cell.text}</strong>
        </Link>
      ) : (
        cell.text
      )}
      {cell.sub ? <div className={styles.meta}>{cell.sub}</div> : null}
      {cell.tags?.map((tag) => (
        <Tag key={tag.label} color={tag.color}>
          {tag.label}
        </Tag>
      ))}
    </div>
  );
}

export function DataTable({
  columns,
  rows,
  emptyText = "ยังไม่มีข้อมูล",
  minWidth = 720,
}: {
  columns: DataColumn[];
  rows: DataRow[];
  emptyText?: string;
  minWidth?: number;
}) {
  return (
    <Table<DataRow>
      rowKey="key"
      columns={columns.map((column) => ({
        ...column,
        render: (_value: unknown, row: DataRow) => renderCell(row.cells[column.key]),
      }))}
      dataSource={rows}
      pagination={false}
      size="middle"
      scroll={{ x: minWidth }}
      locale={{ emptyText }}
    />
  );
}
