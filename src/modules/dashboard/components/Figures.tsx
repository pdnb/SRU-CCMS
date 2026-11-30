/** Stat tiles and share bars of the executive dashboard. No chart library. */
import { Card, Col, Progress, Row, Statistic } from "antd";
import styles from "@/components/common/records.module.css";

export function Figures({
  items,
}: {
  items: Array<{ title: string; value: string | number | null }>;
}) {
  return (
    <Row gutter={[12, 12]}>
      {items.map((item) => (
        <Col key={item.title} xs={12} md={8} xl={Math.max(4, Math.floor(24 / items.length))}>
          <Card size="small">
            <Statistic title={item.title} value={item.value === null ? "—" : String(item.value)} />
          </Card>
        </Col>
      ))}
    </Row>
  );
}

/** How a total splits; the counts are always written next to the bars. */
export function Shares({
  total,
  items,
}: {
  total: number;
  items: Array<{ label: string; count: number }>;
}) {
  const shown = items.filter((item) => item.count > 0);
  if (shown.length === 0) return <span className={styles.meta}>ไม่มีข้อมูล</span>;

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
