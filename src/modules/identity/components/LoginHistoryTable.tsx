"use client";

import { Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { RecordTable } from "@/components/common/RecordTable";

export interface LoginHistoryTableRow {
  id: string;
  userLabel: string | null;
  provider: string;
  success: boolean;
  failureReason: string | null;
  ipAddress: string | null;
  createdAt: string;
}

const columns: ColumnsType<LoginHistoryTableRow> = [
  {
    title: "เวลา",
    dataIndex: "createdAt",
    key: "createdAt",
    width: 190,
  },
  {
    title: "ผู้ใช้",
    dataIndex: "userLabel",
    key: "userLabel",
    width: 220,
    render: (value: string | null) =>
      value ?? <Typography.Text type="secondary">—</Typography.Text>,
  },
  {
    title: "ช่องทาง",
    dataIndex: "provider",
    key: "provider",
    width: 120,
    render: (value: string) =>
      value === "google" ? <Tag color="purple">Google</Tag> : <Tag>Credentials</Tag>,
  },
  {
    title: "ผลลัพธ์",
    dataIndex: "success",
    key: "success",
    width: 120,
    render: (success: boolean) =>
      success ? <Tag color="green">สำเร็จ</Tag> : <Tag color="red">ล้มเหลว</Tag>,
  },
  {
    title: "เหตุผล",
    dataIndex: "failureReason",
    key: "failureReason",
    render: (value: string | null) =>
      value ?? <Typography.Text type="secondary">—</Typography.Text>,
  },
  {
    title: "IP",
    dataIndex: "ipAddress",
    key: "ipAddress",
    width: 140,
    render: (value: string | null) =>
      value ?? <Typography.Text type="secondary">—</Typography.Text>,
  },
];

export function LoginHistoryTable({ rows }: { rows: LoginHistoryTableRow[] }) {
  return (
    <RecordTable<LoginHistoryTableRow>
      columns={columns}
      dataSource={rows}
      minWidth={1000}
      emptyText="ยังไม่มีประวัติการเข้าสู่ระบบ"
    />
  );
}
