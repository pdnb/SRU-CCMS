"use client";

/**
 * Table fed with plain, serialisable cells so Server Components can build rows
 * (dates and money already formatted) without a client component per entity.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { Tag } from "antd";
import { RecordTable, type TableSort } from "./RecordTable";
import styles from "./records.module.css";

export interface TagCell {
  label: string;
  color?: string;
}

export type Cell =
  | string
  | number
  | null
  | {
      text?: string;
      href?: string;
      sub?: string;
      tags?: TagCell[];
      /** Anything already rendered, such as the button that edits the row. */
      node?: ReactNode;
    };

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
      {cell.node}
    </div>
  );
}

export function DataTable({
  columns,
  rows,
  emptyText,
  minWidth,
  sort,
  sortable,
}: {
  columns: DataColumn[];
  rows: DataRow[];
  emptyText?: string;
  minWidth?: number;
  sort?: TableSort;
  sortable?: Readonly<Record<string, string>>;
}) {
  return (
    <RecordTable<DataRow>
      rowKey="key"
      columns={columns.map((column) => ({
        ...column,
        render: (_value: unknown, row: DataRow) => renderCell(row.cells[column.key]),
      }))}
      dataSource={rows}
      emptyText={emptyText}
      minWidth={minWidth}
      sort={sort}
      sortable={sortable}
    />
  );
}
