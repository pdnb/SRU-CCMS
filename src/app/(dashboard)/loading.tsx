import { Card, Skeleton } from "antd";

/** Outline of a page: its heading, then a card of rows. */
export default function Loading() {
  return (
    <div role="status" aria-label="กำลังโหลด">
      <Skeleton active title={{ width: 240 }} paragraph={{ rows: 1, width: 360 }} />
      <Card style={{ marginTop: 16 }}>
        <Skeleton active title={{ width: 180 }} paragraph={{ rows: 8, width: "100%" }} />
      </Card>
    </div>
  );
}
