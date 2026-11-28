import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { TaskPriority, TaskStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { displayNameOf } from "@/modules/identity/access";
import { visibleTaskWhere, type WorkContext } from "@/modules/work-management/access";
import { listReviewQueue } from "@/modules/work-management/approval-service";
import {
  assignedToWhere,
  listInclude,
  openTaskWhere,
  overdueWhere,
  toListRow,
  userName,
} from "@/modules/work-management/task-query-service";

const DUE_SOON_DAYS = 7;
const LIST_SIZE = 5;

function zeroFilled<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

/** Every figure is computed from the tasks visible to this user. */
export async function getTaskDashboard(context: WorkContext, today: Date = todayInBangkok()) {
  const visible = visibleTaskWhere(context);
  const within = (extra: Prisma.TaskWhereInput): Prisma.TaskWhereInput => ({
    AND: [visible, extra],
  });
  const soonLimit = new Date(today.getTime() + DUE_SOON_DAYS * 86_400_000);
  const overdue = within(overdueWhere(today));
  const dueSoon = within({
    AND: [openTaskWhere(), { dueDate: { gte: today, lte: soonLimit } }],
  });
  const mine = within({ AND: [openTaskWhere(), assignedToWhere(context)] });
  const urgentFirst: Prisma.TaskOrderByWithRelationInput[] = [
    { dueDate: { sort: "asc", nulls: "last" } },
    { priority: "desc" },
    { taskNo: "asc" },
  ];
  const list = (where: Prisma.TaskWhereInput) =>
    prisma.task.findMany({ where, orderBy: urgentFirst, take: LIST_SIZE, include: listInclude });

  const [
    statusGroups,
    priorityGroups,
    openAverage,
    overdueCount,
    overdueTasks,
    dueSoonCount,
    myOpenCount,
    myTasks,
    reviewQueue,
    activity,
  ] = await Promise.all([
    prisma.task.groupBy({ by: ["status"], where: visible, _count: { _all: true } }),
    prisma.task.groupBy({
      by: ["priority"],
      where: within(openTaskWhere()),
      _count: { _all: true },
    }),
    prisma.task.aggregate({ where: within(openTaskWhere()), _avg: { progress: true } }),
    prisma.task.count({ where: overdue }),
    list(overdue),
    prisma.task.count({ where: dueSoon }),
    prisma.task.count({ where: mine }),
    list(mine),
    listReviewQueue(context),
    prisma.taskStatusHistory.findMany({
      where: { task: visible },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 10,
      include: { actor: userName, task: { select: { id: true, taskNo: true, title: true } } },
    }),
  ]);

  const byStatus = zeroFilled(Object.values(TaskStatus));
  for (const group of statusGroups) byStatus[group.status] = group._count._all;
  const openByPriority = zeroFilled(Object.values(TaskPriority));
  for (const group of priorityGroups) openByPriority[group.priority] = group._count._all;

  return {
    total: Object.values(byStatus).reduce((sum, count) => sum + count, 0),
    byStatus,
    openByPriority,
    averageOpenProgress: Math.round(openAverage._avg.progress ?? 0),
    overdueCount,
    overdueTasks: overdueTasks.map((task) => toListRow(task, today)),
    dueSoonCount,
    myOpenCount,
    myTasks: myTasks.map((task) => toListRow(task, today)),
    reviewQueue,
    recentActivity: activity.map((row) => ({
      id: row.id,
      taskId: row.task.id,
      taskNo: row.task.taskNo,
      title: row.task.title,
      toStatus: row.toStatus,
      actorName: displayNameOf(row.actor),
      at: row.createdAt,
    })),
  };
}
