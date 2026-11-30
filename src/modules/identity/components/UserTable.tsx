"use client";

import Link from "next/link";
import { Space, Table, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";

export interface UserTableRow {
  id: string;
  username: string | null;
  email: string | null;
  displayName: string;
  status: "ACTIVE" | "INACTIVE";
  roles: Array<{ code: string; name: string }>;
  lastLoginAt: string | null;
  locked: boolean;
}

const columns: ColumnsType<UserTableRow> = [
  {
    title: "ผู้ใช้งาน",
    dataIndex: "displayName",
    key: "displayName",
    render: (_value, row) => (
      <Space orientation="vertical" size={0}>
        <Link href={`/system/users/${row.id}`}>
          <Typography.Text strong>{row.displayName}</Typography.Text>
        </Link>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {row.username ? `@${row.username}` : "บัญชี Google"}
          {row.email ? ` · ${row.email}` : ""}
        </Typography.Text>
      </Space>
    ),
  },
  {
    title: "บทบาท",
    dataIndex: "roles",
    key: "roles",
    render: (roles: UserTableRow["roles"]) =>
      roles.length > 0 ? (
        <Space size={[4, 4]} wrap>
          {roles.map((role) => (
            <Tag key={role.code} color="blue">
              {role.name}
            </Tag>
          ))}
        </Space>
      ) : (
        <Typography.Text type="secondary">ยังไม่ได้รับบทบาท</Typography.Text>
      ),
  },
  {
    title: "สถานะ",
    dataIndex: "status",
    key: "status",
    width: 150,
    render: (_value, row) => (
      <Space size={4} wrap>
        <Tag color={row.status === "ACTIVE" ? "green" : "default"}>
          {row.status === "ACTIVE" ? "ใช้งาน" : "ปิดใช้งาน"}
        </Tag>
        {row.locked ? <Tag color="red">ถูกล็อก</Tag> : null}
      </Space>
    ),
  },
  {
    title: "เข้าสู่ระบบล่าสุด",
    dataIndex: "lastLoginAt",
    key: "lastLoginAt",
    width: 190,
    render: (value: string | null) =>
      value ?? <Typography.Text type="secondary">ยังไม่เคย</Typography.Text>,
  },
  {
    title: "",
    key: "actions",
    width: 100,
    render: (_value, row) => <Link href={`/system/users/${row.id}`}>ดูรายละเอียด</Link>,
  },
];

export function UserTable({ rows }: { rows: UserTableRow[] }) {
  return (
    <Table<UserTableRow>
      rowKey="id"
      columns={columns}
      dataSource={rows}
      pagination={false}
      scroll={{ x: 900 }}
      locale={{ emptyText: "ไม่พบผู้ใช้งานตามเงื่อนไขที่ค้นหา" }}
    />
  );
}
