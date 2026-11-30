"use client";

import Link from "next/link";
import { Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";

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
          <Typography.Text strong>{row.name}</Typography.Text>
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
  {
    title: "",
    key: "actions",
    width: 100,
    render: (_value, row) => <Link href={`/system/roles/${row.id}`}>จัดการ</Link>,
  },
];

export function RoleTable({ rows }: { rows: RoleTableRow[] }) {
  return (
    <Table<RoleTableRow>
      rowKey="id"
      columns={columns}
      dataSource={rows}
      pagination={false}
      scroll={{ x: 800 }}
      locale={{ emptyText: "ยังไม่มีบทบาทในระบบ" }}
    />
  );
}
