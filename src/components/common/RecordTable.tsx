"use client";

/**
 * The one table used by every list and detail page: same density, no built-in
 * pagination (pages are server-side), and sideways scrolling by keyboard.
 */
import { useEffect, useRef } from "react";
import { Table, type TableProps } from "antd";

type RecordTableProps<Row> = Pick<TableProps<Row>, "columns" | "dataSource"> & {
  rowKey?: Extract<keyof Row, string>;
  emptyText?: string;
  minWidth?: number;
};

export function RecordTable<Row extends object>({
  columns,
  dataSource,
  rowKey = "id" as Extract<keyof Row, string>,
  emptyText = "ยังไม่มีข้อมูล",
  minWidth = 720,
}: RecordTableProps<Row>) {
  const container = useRef<HTMLDivElement>(null);

  // A table wider than the screen scrolls sideways; the keyboard must reach it.
  useEffect(() => {
    const scroller = container.current?.querySelector(".ant-table-content");
    if (!scroller) return;
    scroller.setAttribute("tabindex", "0");
    scroller.setAttribute("role", "group");
    scroller.setAttribute("aria-label", "ตารางข้อมูล เลื่อนแนวนอนได้");
  });

  return (
    <div ref={container}>
      <Table<Row>
        rowKey={rowKey}
        columns={columns}
        dataSource={dataSource}
        pagination={false}
        size="middle"
        scroll={{ x: minWidth }}
        locale={{ emptyText }}
      />
    </div>
  );
}
