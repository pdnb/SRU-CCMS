"use client";

/**
 * The one table used by every list and detail page: same density, server-side
 * pages and sorting, and sideways scrolling by keyboard.
 */
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Table, type TableProps } from "antd";

export interface TableSort {
  by: string;
  order: "asc" | "desc";
}

type RecordTableProps<Row> = Pick<TableProps<Row>, "columns" | "dataSource"> & {
  rowKey?: Extract<keyof Row, string>;
  emptyText?: string;
  minWidth?: number;
  sort?: TableSort;
  /** Column key to the `sort` value it asks the server for. */
  sortable?: Readonly<Record<string, string>>;
};

/** Header stays in view from this many rows. */
const STICKY_FROM = 11;

/** Height of the title bar and ribbon, which cover the top of the page. */
function useTopBarHeight(enabled: boolean) {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const bar = document.querySelector<HTMLElement>("[data-app-top]");
    if (!enabled || !bar) return;
    const observer = new ResizeObserver(() => setHeight(bar.offsetHeight));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [enabled]);

  return height;
}

export function RecordTable<Row extends object>({
  columns = [],
  dataSource = [],
  rowKey = "id" as Extract<keyof Row, string>,
  emptyText = "ยังไม่มีข้อมูล",
  minWidth = 720,
  sort,
  sortable = {},
}: RecordTableProps<Row>) {
  const container = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const sticky = dataSource.length >= STICKY_FROM;
  const offsetHeader = useTopBarHeight(sticky);

  // A table wider than the screen scrolls sideways; the keyboard must reach it.
  useEffect(() => {
    const scroller = container.current?.querySelector(".ant-table-body, .ant-table-content");
    if (!scroller) return;
    scroller.setAttribute("tabindex", "0");
    scroller.setAttribute("role", "group");
    scroller.setAttribute("aria-label", "ตารางข้อมูล เลื่อนแนวนอนได้");
  });

  const sortedColumns = columns.map((column) =>
    sort && sortable[String(column.key)]
      ? {
          ...column,
          sorter: true,
          // Never "unsorted": the server always applies some order.
          sortDirections: ["ascend", "descend", "ascend"] as const,
          sortOrder:
            sortable[String(column.key)] === sort.by
              ? (`${sort.order}end` as "ascend" | "descend")
              : null,
        }
      : column,
  ) as NonNullable<TableProps<Row>["columns"]>;

  return (
    <div ref={container}>
      <Table<Row>
        rowKey={rowKey}
        columns={sortedColumns}
        dataSource={dataSource}
        pagination={false}
        size="middle"
        scroll={{ x: minWidth }}
        sticky={sticky ? { offsetHeader } : false}
        locale={{ emptyText }}
        onChange={(_pagination, _filters, sorter) => {
          const next = Array.isArray(sorter) ? sorter[0] : sorter;
          const by = sortable[String(next?.columnKey)];
          if (!by || !next?.order) return;
          const search = new URLSearchParams(params);
          search.set("sort", by);
          search.set("order", next.order === "ascend" ? "asc" : "desc");
          search.delete("page");
          router.push(`${pathname}?${search}`, { scroll: false });
        }}
      />
    </div>
  );
}
