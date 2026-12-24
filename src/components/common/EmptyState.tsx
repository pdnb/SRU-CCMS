"use client";

import { Empty } from "antd";

export function EmptyState({ description = "ยังไม่มีข้อมูล" }: { description?: string }) {
  return (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={description}
      // One line among other content, not a page of its own.
      style={{ marginBlock: 0 }}
    />
  );
}
