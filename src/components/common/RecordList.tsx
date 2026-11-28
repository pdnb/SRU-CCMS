/** Dated history entries (timelines, comments, service records). */
import type { ReactNode } from "react";
import { formatThaiDateTime } from "@/lib/datetime/format";
import styles from "./records.module.css";

export interface RecordEntry {
  id: string;
  title: ReactNode;
  by?: string;
  /** A timestamp is shown in Asia/Bangkok; pass a string for date-only values. */
  at?: Date | string;
  body?: string | null;
  extra?: ReactNode;
}

export function RecordList({
  entries,
  emptyText = "ยังไม่มีรายการ",
}: {
  entries: RecordEntry[];
  emptyText?: string;
}) {
  if (entries.length === 0) return <span className={styles.meta}>{emptyText}</span>;

  return (
    <ul className={styles.items}>
      {entries.map((entry) => (
        <li key={entry.id} className={styles.item}>
          <div>{entry.title}</div>
          <div className={styles.meta}>
            {[entry.by, entry.at instanceof Date ? formatThaiDateTime(entry.at) : entry.at]
              .filter(Boolean)
              .join(" · ")}
          </div>
          {entry.body ? <div className={styles.preWrap}>{entry.body}</div> : null}
          {entry.extra}
        </li>
      ))}
    </ul>
  );
}
