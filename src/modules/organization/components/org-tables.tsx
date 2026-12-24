"use client";

import Link from "next/link";
import { Space, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { RecordTable, type TableSort } from "@/components/common/RecordTable";

export interface DepartmentTableRow {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  path: string;
  depth: number;
  teamCount: number;
  personnelCount: number;
  isActive: boolean;
}

const departmentColumns: ColumnsType<DepartmentTableRow> = [
  {
    title: "หน่วยงาน",
    dataIndex: "name",
    key: "name",
    render: (_value, row) => (
      <div style={{ paddingLeft: row.depth * 16 }}>
        <Link href={`/organization/departments/${row.id}`}>
          <strong>{row.name}</strong>
        </Link>
        <Typography.Text type="secondary" style={{ fontSize: 12, display: "block" }}>
          {row.code}
          {row.shortName ? ` · ${row.shortName}` : ""}
        </Typography.Text>
      </div>
    ),
  },
  {
    title: "เส้นทาง",
    dataIndex: "path",
    key: "path",
    render: (value: string) => (
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {value}
      </Typography.Text>
    ),
  },
  { title: "ทีม", dataIndex: "teamCount", key: "teamCount", width: 80, align: "right" },
  {
    title: "บุคลากร",
    dataIndex: "personnelCount",
    key: "personnelCount",
    width: 100,
    align: "right",
  },
  {
    title: "สถานะ",
    dataIndex: "isActive",
    key: "isActive",
    width: 100,
    render: (isActive: boolean) => (isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>),
  },
];

export function DepartmentTable({ rows, sort }: { rows: DepartmentTableRow[]; sort?: TableSort }) {
  return (
    <RecordTable<DepartmentTableRow>
      sort={sort}
      sortable={{ name: "name" }}
      columns={departmentColumns}
      dataSource={rows}
      minWidth={900}
      emptyText="ยังไม่มีหน่วยงานในโครงสร้าง"
    />
  );
}

export interface PositionTableRow {
  id: string;
  code: string;
  name: string;
  level: number;
  assignmentCount: number;
  isActive: boolean;
}

const positionColumns: ColumnsType<PositionTableRow> = [
  {
    title: "ตำแหน่ง",
    dataIndex: "name",
    key: "name",
    render: (_value, row) => (
      <Space orientation="vertical" size={0}>
        <Link href={`/organization/positions/${row.id}`}>
          <strong>{row.name}</strong>
        </Link>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {row.code}
        </Typography.Text>
      </Space>
    ),
  },
  { title: "ระดับ", dataIndex: "level", key: "level", width: 90, align: "right" },
  {
    title: "ประวัติการดำรงตำแหน่ง",
    dataIndex: "assignmentCount",
    key: "assignmentCount",
    width: 180,
    align: "right",
  },
  {
    title: "สถานะ",
    dataIndex: "isActive",
    key: "isActive",
    width: 100,
    render: (isActive: boolean) => (isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>),
  },
];

export function PositionTable({ rows, sort }: { rows: PositionTableRow[]; sort?: TableSort }) {
  return (
    <RecordTable<PositionTableRow>
      sort={sort}
      sortable={{ name: "name", level: "level" }}
      columns={positionColumns}
      dataSource={rows}
      minWidth={700}
      emptyText="ยังไม่มีตำแหน่งงาน"
    />
  );
}

export interface TeamTableRow {
  id: string;
  code: string;
  name: string;
  departmentName: string;
  memberCount: number;
  leaderName: string | null;
  isActive: boolean;
}

const teamColumns: ColumnsType<TeamTableRow> = [
  {
    title: "ทีมงาน",
    dataIndex: "name",
    key: "name",
    render: (_value, row) => (
      <Space orientation="vertical" size={0}>
        <Link href={`/organization/teams/${row.id}`}>
          <strong>{row.name}</strong>
        </Link>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {row.code} · {row.departmentName}
        </Typography.Text>
      </Space>
    ),
  },
  {
    title: "หัวหน้าทีม",
    dataIndex: "leaderName",
    key: "leaderName",
    render: (value: string | null) =>
      value ?? <Typography.Text type="secondary">ยังไม่มี</Typography.Text>,
  },
  { title: "สมาชิก", dataIndex: "memberCount", key: "memberCount", width: 90, align: "right" },
  {
    title: "สถานะ",
    dataIndex: "isActive",
    key: "isActive",
    width: 100,
    render: (isActive: boolean) => (isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>),
  },
];

export function TeamTable({ rows, sort }: { rows: TeamTableRow[]; sort?: TableSort }) {
  return (
    <RecordTable<TeamTableRow>
      sort={sort}
      sortable={{ name: "name" }}
      columns={teamColumns}
      dataSource={rows}
      minWidth={800}
      emptyText="ยังไม่มีทีมงาน"
    />
  );
}

export interface PersonnelTableRow {
  id: string;
  employeeCode: string;
  displayName: string;
  departmentName: string | null;
  positionName: string | null;
  teamNames: string[];
  status: "ACTIVE" | "INACTIVE" | "RETIRED";
  username: string | null;
}

const statusColors: Record<PersonnelTableRow["status"], string> = {
  ACTIVE: "green",
  INACTIVE: "orange",
  RETIRED: "default",
};

const statusLabels: Record<PersonnelTableRow["status"], string> = {
  ACTIVE: "ปฏิบัติงาน",
  INACTIVE: "ระงับ",
  RETIRED: "พ้นสภาพ",
};

const personnelColumns: ColumnsType<PersonnelTableRow> = [
  {
    title: "บุคลากร",
    dataIndex: "displayName",
    key: "displayName",
    render: (_value, row) => (
      <Space orientation="vertical" size={0}>
        <Link href={`/organization/personnel/${row.id}`}>
          <strong>{row.displayName}</strong>
        </Link>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {row.employeeCode}
          {row.username ? ` · @${row.username}` : ""}
        </Typography.Text>
      </Space>
    ),
  },
  {
    title: "หน่วยงาน / ตำแหน่ง",
    key: "assignment",
    render: (_value, row) => (
      <Space orientation="vertical" size={0}>
        <span>{row.departmentName ?? "—"}</span>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {row.positionName ?? "ไม่ระบุตำแหน่ง"}
        </Typography.Text>
      </Space>
    ),
  },
  {
    title: "ทีม",
    dataIndex: "teamNames",
    key: "teamNames",
    render: (teamNames: string[]) =>
      teamNames.length > 0 ? (
        <Space size={[4, 4]} wrap>
          {teamNames.map((name) => (
            <Tag key={name}>{name}</Tag>
          ))}
        </Space>
      ) : (
        <Typography.Text type="secondary">—</Typography.Text>
      ),
  },
  {
    title: "สถานะ",
    dataIndex: "status",
    key: "status",
    width: 110,
    render: (status: PersonnelTableRow["status"]) => (
      <Tag color={statusColors[status]}>{statusLabels[status]}</Tag>
    ),
  },
];

export function PersonnelTable({ rows, sort }: { rows: PersonnelTableRow[]; sort?: TableSort }) {
  return (
    <RecordTable<PersonnelTableRow>
      sort={sort}
      sortable={{ displayName: "name" }}
      columns={personnelColumns}
      dataSource={rows}
      minWidth={900}
      emptyText="ไม่พบบุคลากรตามเงื่อนไขที่ค้นหา"
    />
  );
}
