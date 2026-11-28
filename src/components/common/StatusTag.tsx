import { Tag } from "antd";

export type StatusTagValue = "ok" | "degraded" | "fail" | "unknown";

const STATUS_MAP: Record<StatusTagValue, { color: string; label: string }> = {
  ok: { color: "success", label: "ปกติ" },
  degraded: { color: "warning", label: "ทำงานบางส่วน" },
  fail: { color: "error", label: "ขัดข้อง" },
  unknown: { color: "default", label: "ไม่ทราบสถานะ" },
};

export function StatusTag({ status }: { status: StatusTagValue }) {
  const config = STATUS_MAP[status];

  return <Tag color={config.color}>{config.label}</Tag>;
}
