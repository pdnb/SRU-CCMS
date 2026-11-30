/** Notifications raised by task changes. */
import "server-only";
import type { NotificationType, TaskStatus } from "@/generated/prisma/enums";
import { notify } from "@/modules/notification/notify";
import { usersOfPersonnel, usersWho } from "@/modules/notification/recipients";
import type { Tx } from "@/modules/service-shared/records";
import { approvalBlockReason } from "@/modules/work-management/access";

const loadTask = (tx: Tx, taskId: string) =>
  tx.task.findUniqueOrThrow({
    where: { id: taskId },
    include: { assignees: { where: { removedAt: null } } },
  });

type Task = Awaited<ReturnType<typeof loadTask>>;

const about = (task: Task, type: NotificationType, title: string) => ({
  type,
  title,
  body: `${task.taskNo} ${task.title}`,
  linkPath: `/work/tasks/${task.id}`,
  entityType: "task",
  entityId: task.id,
});

const assigneeUsers = (tx: Tx, task: Task) =>
  usersOfPersonnel(
    tx,
    task.assignees.map((row) => row.personnelId),
  );

export async function notifyTaskAssigned(
  tx: Tx,
  taskId: string,
  personnelIds: readonly string[],
  actorUserId: string,
): Promise<void> {
  if (personnelIds.length === 0) return;
  const task = await loadTask(tx, taskId);
  await notify(tx, {
    ...about(task, "TASK_ASSIGNED", "คุณได้รับมอบหมายงาน"),
    recipients: await usersOfPersonnel(tx, personnelIds),
    actorUserId,
  });
}

/** Tells the people who may decide the approval step now waiting. */
export async function notifyTaskReviewers(
  tx: Tx,
  taskId: string,
  actorUserId: string,
): Promise<void> {
  const task = await loadTask(tx, taskId);
  const rows = await tx.taskApproval.findMany({
    where: { taskId, round: task.submissionRound },
    orderBy: { stepOrder: "asc" },
  });
  const step = rows.find((row) => row.status === "PENDING");
  if (!step) return;

  const previousDeciderIds = rows.flatMap((row) => (row.decidedById ? [row.decidedById] : []));
  const shape = {
    departmentId: task.departmentId,
    teamId: task.teamId,
    createdById: task.createdById,
    assigneePersonnelIds: task.assignees.map((row) => row.personnelId),
  };
  const reviewers = await usersWho(
    tx,
    "work.tasks.review",
    (context) =>
      approvalBlockReason(context, {
        step,
        task: shape,
        submittedById: step.submittedById,
        previousDeciderIds,
      }) === null,
  );

  await notify(tx, {
    ...about(task, "TASK_SUBMITTED", "มีงานรอตรวจรับ"),
    recipients: reviewers,
    actorUserId,
  });
}

function messageFor(from: TaskStatus, to: TaskStatus): [NotificationType, string] | null {
  if (from === "DRAFT" && to === "ASSIGNED") return ["TASK_ASSIGNED", "คุณได้รับมอบหมายงาน"];
  if (to === "CANCELLED" && from !== "DRAFT") return ["TASK_CANCELLED", "งานถูกยกเลิก"];
  if (to === "COMPLETED") return ["TASK_COMPLETED", "งานได้รับการตรวจรับแล้ว"];
  if (to === "REVISION_REQUIRED") return ["TASK_RETURNED", "งานถูกส่งกลับให้แก้ไข"];
  return null;
}

export async function notifyTaskStatus(
  tx: Tx,
  taskId: string,
  from: TaskStatus,
  to: TaskStatus,
  actorUserId: string,
): Promise<void> {
  if (to === "SUBMITTED") return notifyTaskReviewers(tx, taskId, actorUserId);

  const message = messageFor(from, to);
  if (!message) return;

  const task = await loadTask(tx, taskId);
  const recipients = await assigneeUsers(tx, task);
  if (to === "COMPLETED") recipients.push(task.createdById);

  await notify(tx, { ...about(task, ...message), recipients, actorUserId });
}
