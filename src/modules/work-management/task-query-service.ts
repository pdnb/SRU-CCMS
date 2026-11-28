import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { displayNameOf } from "@/modules/identity/access";
import { canViewTask, visibleTaskWhere, type WorkContext } from "@/modules/work-management/access";
import { pendingStep } from "@/modules/work-management/approval-service";
import { taskNotFound } from "@/modules/work-management/errors";
import type { TaskListQuery } from "@/modules/work-management/schemas";
import { taskActions } from "@/modules/work-management/task-actions";
import { CLOSED_TASK_STATUSES, isOverdue } from "@/modules/work-management/task-lifecycle";
import { accessShape } from "@/modules/work-management/task-transaction";
import { buildTimeline } from "@/modules/work-management/timeline";

export const userName = {
  select: { username: true, email: true, profile: { select: { displayName: true } } },
} satisfies Prisma.UserDefaultArgs;

export function openTaskWhere(): Prisma.TaskWhereInput {
  return { status: { notIn: [...CLOSED_TASK_STATUSES] } };
}

export function overdueWhere(today: Date): Prisma.TaskWhereInput {
  return { AND: [openTaskWhere(), { dueDate: { lt: today } }] };
}

export function assignedToWhere(context: WorkContext): Prisma.TaskWhereInput {
  return {
    assignees: {
      some: {
        removedAt: null,
        // A user without personnel matches nobody.
        personnelId: context.personnelId ?? "00000000-0000-0000-0000-000000000000",
      },
    },
  };
}

export const listInclude = {
  department: { select: { name: true } },
  project: { select: { code: true } },
  assignees: {
    where: { removedAt: null },
    select: { isPrimary: true, personnel: { select: { displayName: true } } },
  },
} satisfies Prisma.TaskInclude;

export function toListRow(
  task: Prisma.TaskGetPayload<{ include: typeof listInclude }>,
  today: Date,
) {
  return {
    id: task.id,
    taskNo: task.taskNo,
    title: task.title,
    status: task.status,
    priority: task.priority,
    progress: task.progress,
    dueDate: task.dueDate,
    overdue: isOverdue(task, today),
    departmentName: task.department.name,
    projectCode: task.project?.code ?? null,
    primaryName: task.assignees.find((row) => row.isPrimary)?.personnel.displayName ?? null,
    assigneeCount: task.assignees.length,
  };
}

export type TaskListRow = ReturnType<typeof toListRow>;

export async function queryTasks(
  context: WorkContext,
  query: TaskListQuery,
  today: Date = todayInBangkok(),
) {
  const filters: Prisma.TaskWhereInput[] = [visibleTaskWhere(context)];

  if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.priority !== "ALL") filters.push({ priority: query.priority });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.projectId) filters.push({ projectId: query.projectId });
  if (query.view === "mine") filters.push(assignedToWhere(context));
  if (query.view === "created") filters.push({ createdById: context.userId });
  if (query.overdue) filters.push(overdueWhere(today));
  if (query.q) {
    filters.push({
      OR: [
        { taskNo: { contains: query.q, mode: "insensitive" } },
        { title: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.TaskWhereInput = { AND: filters };
  const primaryOrder: Prisma.TaskOrderByWithRelationInput =
    query.sort === "dueDate"
      ? { dueDate: { sort: query.order, nulls: "last" } }
      : { [query.sort]: query.order };

  const [tasks, total] = await Promise.all([
    prisma.task.findMany({
      where,
      orderBy: [primaryOrder, { taskNo: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: listInclude,
    }),
    prisma.task.count({ where }),
  ]);

  return {
    rows: tasks.map((task) => toListRow(task, today)),
    total,
    page: query.page,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

const detailInclude = {
  department: { select: { id: true, name: true } },
  team: { select: { id: true, name: true } },
  project: { select: { id: true, code: true, name: true } },
  approvalWorkflow: { select: { id: true, name: true } },
  createdBy: userName,
  completedBy: userName,
  assignees: {
    orderBy: [{ assignedAt: "asc" }, { id: "asc" }],
    include: {
      personnel: { select: { id: true, displayName: true, userId: true } },
      assignedBy: userName,
      removedBy: userName,
    },
  },
  statusHistory: { include: { actor: userName } },
  updates: { include: { author: userName } },
  comments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { author: userName } },
  approvals: {
    orderBy: [{ round: "asc" }, { stepOrder: "asc" }],
    include: { submittedBy: userName, decidedBy: userName },
  },
  attachments: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { uploadedBy: userName, deletedBy: userName },
  },
  dependencies: {
    include: {
      dependsOn: { include: { assignees: { where: { removedAt: null } } } },
    },
  },
} satisfies Prisma.TaskInclude;

export async function getTaskDetail(
  taskId: string,
  context: WorkContext,
  today: Date = todayInBangkok(),
) {
  const task = await prisma.task.findUnique({ where: { id: taskId }, include: detailInclude });
  if (!task) throw taskNotFound();

  const activeAssignees = task.assignees.filter((row) => row.removedAt === null);
  const access = accessShape({ ...task, assignees: activeAssignees });
  if (!canViewTask(context, access)) throw taskNotFound();

  const changes = await prisma.auditLog.findMany({
    where: {
      entityType: "task",
      entityId: taskId,
      action: {
        in: ["work.task.updated", "work.task.dependency_added", "work.task.dependency_removed"],
      },
    },
    include: { actor: userName },
  });

  const currentRound = task.approvals.filter((row) => row.round === task.submissionRound);
  const { step, previousDeciderIds } = pendingStep(currentRound);
  const attachments = task.attachments.filter((row) => row.deletedAt === null);

  return {
    task,
    overdue: isOverdue(task, today),
    createdByName: displayNameOf(task.createdBy),
    completedByName: task.completedBy ? displayNameOf(task.completedBy) : null,
    assignees: activeAssignees,
    approvals: task.approvals,
    comments: task.comments,
    attachments,
    evidenceCount: attachments.filter((row) => row.kind === "EVIDENCE").length,
    dependencies: task.dependencies.map(({ dependsOn }) => {
      const visible = canViewTask(context, accessShape(dependsOn));
      return {
        id: dependsOn.id,
        taskNo: dependsOn.taskNo,
        status: dependsOn.status,
        // Enough to explain why work cannot start, without leaking the content.
        title: visible ? dependsOn.title : null,
      };
    }),
    timeline: buildTimeline(task, changes),
    actions: taskActions(context, {
      status: task.status,
      access,
      primaryPersonnelId: activeAssignees.find((row) => row.isPrimary)?.personnelId ?? null,
      pendingStep: step ?? null,
      previousDeciderIds,
    }),
  };
}

export type TaskDetail = Awaited<ReturnType<typeof getTaskDetail>>;
