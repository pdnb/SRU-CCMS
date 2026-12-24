import { Progress } from "antd";
import { EmptyState } from "@/components/common/EmptyState";
import styles from "@/components/common/records.module.css";

/** How a total splits; the counts are always written next to the bars. */
export function Shares({
  total,
  items,
}: {
  total: number;
  items: Array<{ label: string; count: number }>;
}) {
  const shown = items.filter((item) => item.count > 0);
  if (shown.length === 0) return <EmptyState />;

  return (
    <ul className={styles.items}>
      {shown.map((item) => (
        <li key={item.label}>
          <div className={styles.row}>
            <span>{item.label}</span>
            <strong>{item.count}</strong>
          </div>
          <Progress
            percent={Math.round((item.count * 100) / total)}
            size="small"
            aria-label={`${item.label} ${item.count} จาก ${total}`}
          />
        </li>
      ))}
    </ul>
  );
}
