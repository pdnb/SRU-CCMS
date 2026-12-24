"use client";

import Link from "next/link";
import { Space, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { RecordTable } from "@/components/common/RecordTable";

export interface RoleTableRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissionCount: number;
  userCount: number;
}

const columns: ColumnsType<RoleTableRow> = [
  {
    title: "บทบาท",
    dataIndex: "name",
    key: "name",
    render: (_value, row) => (
      <Space orientation="vertical" size={0}>
        <Link href={`/system/roles/${row.id}`}>
          <strong>{row.name}</strong>
        </Link>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {row.code}
        </Typography.Text>
      </Space>
    ),
  },
  {
    title: "คำอธิบาย",
    dataIndex: "description",
    key: "description",
    render: (value: string | null) =>
      value ?? <Typography.Text type="secondary">—</Typography.Text>,
  },
  {
    title: "ประเภท",
    dataIndex: "isSystem",
    key: "isSystem",
    width: 120,
    render: (isSystem: boolean) =>
      isSystem ? <Tag color="gold">บทบาทระบบ</Tag> : <Tag>กำหนดเอง</Tag>,
  },
  {
    title: "สิทธิ์",
    dataIndex: "permissionCount",
    key: "permissionCount",
    width: 100,
    align: "right",
  },
  {
    title: "ผู้ใช้",
    dataIndex: "userCount",
    key: "userCount",
    width: 100,
    align: "right",
  },
];

export function RoleTable({ rows }: { rows: RoleTableRow[] }) {
  return (
    <RecordTable<RoleTableRow>
      columns={columns}
      dataSource={rows}
      minWidth={800}
      emptyText="ยังไม่มีบทบาทในระบบ"
    />
  );
}
