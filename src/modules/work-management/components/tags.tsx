import { Tag } from "antd";
import type { TaskPriority, TaskStatus } from "@/generated/prisma/enums";
import {
  TASK_PRIORITY_COLORS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_COLORS,
  TASK_STATUS_LABELS,
} from "@/modules/work-management/labels";

export function TaskStatusTag({ status }: { status: TaskStatus }) {
  return <Tag color={TASK_STATUS_COLORS[status]}>{TASK_STATUS_LABELS[status]}</Tag>;
}

export function TaskPriorityTag({ priority }: { priority: TaskPriority }) {
  return <Tag color={TASK_PRIORITY_COLORS[priority]}>{TASK_PRIORITY_LABELS[priority]}</Tag>;
}

export function OverdueTag() {
  return <Tag color="red">เกินกำหนด</Tag>;
}
