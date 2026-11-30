import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { TaskStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";
import { notifyTaskStatus } from "@/modules/notification/events/task-events";
import {
  canViewTask,
  type TaskAccessShape,
  type WorkContext,
} from "@/modules/work-management/access";
import { invalidStatus, taskNotFound } from "@/modules/work-management/errors";
import { canTransition } from "@/modules/work-management/task-lifecycle";

export type Tx = Prisma.TransactionClient;

const lockedInclude = {
  assignees: { where: { removedAt: null } },
} satisfies Prisma.TaskInclude;

export type LockedTask = Prisma.TaskGetPayload<{ include: typeof lockedInclude }>;

export function accessShape(task: {
  departmentId: string;
  teamId: string | null;
  createdById: string;
  assignees: ReadonlyArray<{ personnelId: string }>;
}): TaskAccessShape {
  return {
    departmentId: task.departmentId,
    teamId: task.teamId,
    createdById: task.createdById,
    assigneePersonnelIds: task.assignees.map((assignee) => assignee.personnelId),
  };
}

/**
 * Runs a task mutation with the task row locked, so every status, permission and
 * evidence check sees the same state it is about to change.
 */
export function withLockedTask<T>(
  taskId: string,
  context: WorkContext,
  run: (tx: Tx, task: LockedTask) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${taskId}::uuid FOR UPDATE`;
      const task = await tx.task.findUnique({ where: { id: taskId }, include: lockedInclude });

      if (!task || !canViewTask(context, accessShape(task))) throw taskNotFound();

      return run(tx, task);
    },
    { maxWait: 10_000, timeout: 15_000 },
  );
}

export async function auditTask(
  tx: Tx,
  actor: ActorContext,
  action: string,
  taskId: string,
  changes?: Prisma.InputJsonValue,
): Promise<void> {
  await writeAudit(
    {
      actorUserId: actor.actorUserId,
      action,
      entityType: "task",
      entityId: taskId,
      changes,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    tx,
  );
}

/** The only way a task changes status: validated, recorded and audited. */
export async function changeStatus(
  tx: Tx,
  task: { id: string; status: TaskStatus },
  to: TaskStatus,
  actor: ActorContext,
  options: { note?: string; data?: Prisma.TaskUncheckedUpdateInput } = {},
): Promise<void> {
  if (!canTransition(task.status, to)) throw invalidStatus();

  const from = task.status;
  await tx.task.update({ where: { id: task.id }, data: { ...options.data, status: to } });
  await tx.taskStatusHistory.create({
    data: {
      taskId: task.id,
      fromStatus: from,
      toStatus: to,
      actorId: actor.actorUserId,
      note: options.note,
    },
  });
  await auditTask(tx, actor, "work.task.status_changed", task.id, { from, to });
  await notifyTaskStatus(tx, task.id, from, to, actor.actorUserId);
  task.status = to;
}
