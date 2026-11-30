import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { TaskStatus } from "@/generated/prisma/enums";
import { formatThaiDate } from "@/lib/datetime/format";
import { prisma } from "@/lib/db/prisma";
import { bangkokDay } from "@/modules/reporting/period";
import { inUnit, type ReportScope } from "@/modules/reporting/report-scope";
import type { ReportColumn } from "@/modules/reporting/model";
import { visibleTaskWhere, type WorkContext } from "@/modules/work-management/access";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/modules/work-management/labels";
import { isOverdue } from "@/modules/work-management/task-lifecycle";

/** Tasks due in the year; a task without a due date belongs to the year it was created. */
export const tasksOfYear = (scope: ReportScope): Prisma.TaskWhereInput => ({
  ...inUnit(scope.departmentIds),
  OR: [{ dueDate: scope.window.dates }, { dueDate: null, createdAt: scope.window.instants }],
});

export async function fetchTasks(scope: ReportScope, context: WorkContext, status?: string) {
  return prisma.task.findMany({
    where: {
      AND: [
        visibleTaskWhere(context),
        tasksOfYear(scope),
        status ? { status: status as TaskStatus } : {},
      ],
    },
    include: { department: { select: { name: true } } },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { taskNo: "asc" }],
  });
}

export type TaskRecord = Awaited<ReturnType<typeof fetchTasks>>[number];

export function summarizeTasks(records: readonly TaskRecord[], today: Date) {
  const byStatus = Object.fromEntries(
    Object.values(TaskStatus).map((status) => [status, 0]),
  ) as Record<TaskStatus, number>;
  for (const record of records) byStatus[record.status] += 1;

  return {
    total: records.length,
    completed: byStatus.COMPLETED,
    cancelled: byStatus.CANCELLED,
    open: records.length - byStatus.COMPLETED - byStatus.CANCELLED,
    overdue: records.filter((record) => isOverdue(record, today)).length,
    byStatus,
  };
}

function timeliness(record: TaskRecord, today: Date): string {
  if (record.status === "CANCELLED" || !record.dueDate) return "—";
  if (record.completedAt) {
    return bangkokDay(record.completedAt) <= record.dueDate ? "เสร็จตามกำหนด" : "เสร็จล่าช้า";
  }
  return isOverdue(record, today) ? "เกินกำหนด" : "ยังไม่ถึงกำหนด";
}

export const taskColumns: ReportColumn[] = [
  { key: "taskNo", title: "เลขที่งาน", type: "text", weight: 1.3 },
  { key: "title", title: "ชื่องาน", type: "text", weight: 3 },
  { key: "department", title: "หน่วยงาน", type: "text", weight: 1.6 },
  { key: "priority", title: "ความสำคัญ", type: "text" },
  { key: "status", title: "สถานะ", type: "text", weight: 1.2 },
  { key: "dueDate", title: "กำหนดส่ง", type: "text", weight: 1.1, sortKey: "dueDateKey" },
  { key: "completedOn", title: "วันที่เสร็จ", type: "text", weight: 1.1, sortKey: "completedKey" },
  { key: "timeliness", title: "ผลตามกำหนด", type: "text", weight: 1.2 },
  { key: "progress", title: "คืบหน้า (%)", type: "number", weight: 0.8 },
];

const isoDay = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

export function taskRow(record: TaskRecord, today: Date) {
  const completed = record.completedAt ? bangkokDay(record.completedAt) : null;
  return {
    taskNo: record.taskNo,
    title: record.title,
    department: record.department.name,
    priority: TASK_PRIORITY_LABELS[record.priority],
    status: TASK_STATUS_LABELS[record.status],
    dueDate: record.dueDate ? formatThaiDate(record.dueDate) : null,
    dueDateKey: isoDay(record.dueDate),
    completedOn: completed ? formatThaiDate(completed) : null,
    completedKey: isoDay(completed),
    timeliness: timeliness(record, today),
    progress: record.progress,
  };
}
