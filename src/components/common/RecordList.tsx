/** Dated entries: files, comments and the history of a record. */
import type { ReactNode } from "react";
import { Avatar, Timeline } from "antd";
import { EmptyState } from "@/components/common/EmptyState";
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

const when = ({ at }: RecordEntry) => (at instanceof Date ? formatThaiDateTime(at) : at);

function Entry({ entry, meta }: { entry: RecordEntry; meta: string }) {
  return (
    <>
      <div>{entry.title}</div>
      {meta ? <div className={styles.meta}>{meta}</div> : null}
      {entry.body ? <div className={styles.preWrap}>{entry.body}</div> : null}
    </>
  );
}

export function RecordList({
  entries,
  emptyText = "ยังไม่มีรายการ",
  variant = "list",
}: {
  entries: RecordEntry[];
  emptyText?: string;
  /** `timeline` for history, `comments` for messages between people. */
  variant?: "list" | "timeline" | "comments";
}) {
  if (entries.length === 0) return <EmptyState description={emptyText} />;

  const metaOf = (entry: RecordEntry) => [entry.by, when(entry)].filter(Boolean).join(" · ");

  if (variant === "timeline") {
    return (
      <Timeline
        items={entries.map((entry) => ({
          key: entry.id,
          content: (
            <>
              <Entry entry={entry} meta={metaOf(entry)} />
              {entry.extra}
            </>
          ),
        }))}
      />
    );
  }

  if (variant === "comments") {
    return (
      <ul className={styles.items}>
        {entries.map((entry) => (
          <li key={entry.id} className={styles.comment}>
            <Avatar aria-hidden className={styles.avatar}>
              {entry.by?.trim().charAt(0) ?? "?"}
            </Avatar>
            <div className={styles.commentBody}>
              <div className={styles.commentHead}>
                <strong>{entry.by}</strong>
                <span className={styles.meta}>{when(entry)}</span>
                {entry.title}
              </div>
              {entry.body ? <div className={styles.preWrap}>{entry.body}</div> : null}
              {entry.extra}
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className={styles.items}>
      {entries.map((entry) => (
        <li key={entry.id} className={`${styles.item} ${styles.entry}`}>
          <div className={styles.entryBody}>
            <Entry entry={entry} meta={metaOf(entry)} />
          </div>
          {entry.extra}
        </li>
      ))}
    </ul>
  );
}
