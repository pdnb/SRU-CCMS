"use client";

import Link from "next/link";
import { Progress, Space, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { RecordTable, type TableSort } from "@/components/common/RecordTable";
import type {
  ProjectStatus,
  TaskPriority,
  TaskStatus,
  WorkPlanStatus,
} from "@/generated/prisma/enums";
import { PROJECT_STATUS_LABELS, WORK_PLAN_STATUS_LABELS } from "@/modules/work-management/labels";
import { OverdueTag, TaskPriorityTag, TaskStatusTag } from "./tags";
import styles from "@/components/common/records.module.css";

export interface TaskTableRow {
  id: string;
  taskNo: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  progress: number;
  dueLabel: string | null;
  overdue: boolean;
  departmentName: string;
  projectCode: string | null;
  primaryName: string | null;
  assigneeCount: number;
}

const progressBar = (value: number) => (
  <Progress percent={value} size="small" aria-label="ความคืบหน้า" />
);

const taskColumns: ColumnsType<TaskTableRow> = [
  {
    title: "งาน",
    key: "title",
    render: (_value, row) => (
      <div>
        <Link href={`/work/tasks/${row.id}`}>
          <strong>{row.title}</strong>
        </Link>
        <div className={styles.meta}>
          {row.taskNo} · {row.departmentName}
          {row.projectCode ? ` · ${row.projectCode}` : ""}
        </div>
      </div>
    ),
  },
  {
    title: "ผู้รับผิดชอบหลัก",
    key: "primary",
    width: 170,
    render: (_value, row) =>
      row.primaryName ? (
        <>
          {row.primaryName}
          {row.assigneeCount > 1 ? (
            <div className={styles.meta}>และอีก {row.assigneeCount - 1} คน</div>
          ) : null}
        </>
      ) : (
        <span className={styles.meta}>ยังไม่มอบหมาย</span>
      ),
  },
  {
    title: "กำหนดส่ง",
    key: "due",
    width: 130,
    render: (_value, row) => (
      <Space orientation="vertical" size={2}>
        <span>{row.dueLabel ?? "—"}</span>
        {row.overdue ? <OverdueTag /> : null}
      </Space>
    ),
  },
  {
    title: "ความสำคัญ",
    key: "priority",
    width: 110,
    render: (_value, row) => <TaskPriorityTag priority={row.priority} />,
  },
  {
    title: "สถานะ",
    key: "status",
    width: 140,
    render: (_value, row) => <TaskStatusTag status={row.status} />,
  },
  { title: "ความคืบหน้า", dataIndex: "progress", width: 150, render: progressBar },
];

export function TaskTable({
  rows,
  sort,
  emptyText = "ไม่พบงานตามเงื่อนไข",
}: {
  rows: TaskTableRow[];
  sort?: TableSort;
  emptyText?: string;
}) {
  return (
    <RecordTable<TaskTableRow>
      sort={sort}
      sortable={{ title: "title", due: "dueDate", priority: "priority", status: "status" }}
      columns={taskColumns}
      dataSource={rows}
      minWidth={950}
      emptyText={emptyText}
    />
  );
}

export interface PlanTableRow {
  id: string;
  code: string;
  name: string;
  status: WorkPlanStatus;
  fiscalYear: number;
  departmentName: string;
  projectCount: number;
  progress: number;
}

const planColumns: ColumnsType<PlanTableRow> = [
  {
    title: "แผนงาน",
    key: "name",
    render: (_value, row) => (
      <div>
        <Link href={`/work/plans/${row.id}`}>
          <strong>{row.name}</strong>
        </Link>
        <div className={styles.meta}>
          {row.code} · {row.departmentName}
        </div>
      </div>
    ),
  },
  { title: "ปีงบประมาณ", dataIndex: "fiscalYear", width: 120 },
  { title: "โครงการ", dataIndex: "projectCount", width: 100, align: "right" },
  {
    title: "สถานะ",
    dataIndex: "status",
    width: 120,
    render: (status: WorkPlanStatus) => <Tag>{WORK_PLAN_STATUS_LABELS[status]}</Tag>,
  },
  { title: "ความคืบหน้างาน", dataIndex: "progress", width: 170, render: progressBar },
];

export function PlanTable({ rows, sort }: { rows: PlanTableRow[]; sort?: TableSort }) {
  return (
    <RecordTable<PlanTableRow>
      sort={sort}
      sortable={{ name: "name" }}
      columns={planColumns}
      dataSource={rows}
      minWidth={800}
      emptyText="ไม่พบแผนงาน"
    />
  );
}

export interface ProjectTableRow {
  id: string;
  code: string;
  name: string;
  status: ProjectStatus;
  departmentName: string;
  planCode: string | null;
  managerName: string | null;
  endLabel: string | null;
  taskTotal: number;
  taskCompleted: number;
  progress: number;
}

const projectColumns: ColumnsType<ProjectTableRow> = [
  {
    title: "โครงการ",
    key: "name",
    render: (_value, row) => (
      <div>
        <Link href={`/work/projects/${row.id}`}>
          <strong>{row.name}</strong>
        </Link>
        <div className={styles.meta}>
          {row.code} · {row.departmentName}
          {row.planCode ? ` · ${row.planCode}` : ""}
        </div>
      </div>
    ),
  },
  {
    title: "ผู้จัดการโครงการ",
    dataIndex: "managerName",
    width: 170,
    render: (value: string | null) => value ?? "—",
  },
  {
    title: "สิ้นสุด",
    dataIndex: "endLabel",
    width: 120,
    render: (value: string | null) => value ?? "—",
  },
  {
    title: "งานเสร็จ",
    key: "tasks",
    width: 100,
    align: "right",
    render: (_value, row) => `${row.taskCompleted}/${row.taskTotal}`,
  },
  {
    title: "สถานะ",
    dataIndex: "status",
    width: 130,
    render: (status: ProjectStatus) => <Tag>{PROJECT_STATUS_LABELS[status]}</Tag>,
  },
  { title: "ความคืบหน้า", dataIndex: "progress", width: 160, render: progressBar },
];

export function ProjectTable({ rows, sort }: { rows: ProjectTableRow[]; sort?: TableSort }) {
  return (
    <RecordTable<ProjectTableRow>
      sort={sort}
      sortable={{ name: "name" }}
      columns={projectColumns}
      dataSource={rows}
      minWidth={950}
      emptyText="ไม่พบโครงการ"
    />
  );
}
