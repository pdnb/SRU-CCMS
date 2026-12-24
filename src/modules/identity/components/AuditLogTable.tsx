"use client";

import { Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { RecordTable } from "@/components/common/RecordTable";

export interface AuditLogTableRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorName: string | null;
  ipAddress: string | null;
  createdAt: string;
  summary: string;
}

const columns: ColumnsType<AuditLogTableRow> = [
  {
    title: "เวลา",
    dataIndex: "createdAt",
    key: "createdAt",
    width: 190,
  },
  {
    title: "ผู้ดำเนินการ",
    dataIndex: "actorName",
    key: "actorName",
    width: 200,
    render: (value: string | null) =>
      value ?? <Typography.Text type="secondary">ระบบ/ไม่ระบุ</Typography.Text>,
  },
  {
    title: "การกระทำ",
    dataIndex: "action",
    key: "action",
    width: 240,
    render: (value: string) => <Tag color="geekblue">{value}</Tag>,
  },
  {
    title: "รายละเอียด",
    dataIndex: "summary",
    key: "summary",
    render: (value: string) => <Typography.Text style={{ fontSize: 13 }}>{value}</Typography.Text>,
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

export function AuditLogTable({ rows }: { rows: AuditLogTableRow[] }) {
  return (
    <RecordTable<AuditLogTableRow>
      columns={columns}
      dataSource={rows}
      minWidth={1000}
      emptyText="ไม่พบบันทึกการตรวจสอบตามเงื่อนไขที่ค้นหา"
    />
  );
}
