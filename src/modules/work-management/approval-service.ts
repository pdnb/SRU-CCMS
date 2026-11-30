import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { notifyTaskReviewers } from "@/modules/notification/events/task-events";
import {
  approvalBlockReason,
  can,
  visibleTaskWhere,
  type WorkContext,
} from "@/modules/work-management/access";
import {
  conflict,
  denied,
  invalidStatus,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";
import { REVIEW_TASK_STATUSES } from "@/modules/work-management/task-lifecycle";
import {
  accessShape,
  auditTask,
  changeStatus,
  withLockedTask,
  type LockedTask,
  type Tx,
} from "@/modules/work-management/task-transaction";

const BLOCK_ERRORS = {
  NOT_ELIGIBLE: ["NOT_ELIGIBLE", "คุณไม่ใช่ผู้มีสิทธิ์อนุมัติในขั้นตอนนี้"],
  OWN_WORK: ["SELF_APPROVAL", "ไม่สามารถอนุมัติงานที่ตนเองรับผิดชอบหรือเป็นผู้ส่ง"],
  ALREADY_DECIDED: ["ALREADY_DECIDED", "คุณอนุมัติขั้นตอนอื่นของรอบนี้ไปแล้ว"],
} as const;

function loadRound(tx: Tx, task: LockedTask) {
  return tx.taskApproval.findMany({
    where: { taskId: task.id, round: task.submissionRound },
    orderBy: { stepOrder: "asc" },
  });
}

type ApprovalRow = Awaited<ReturnType<typeof loadRound>>[number];

/** The step awaiting a decision, and who already decided earlier ones. */
export function pendingStep<Row extends { status: string; decidedById: string | null }>(
  rows: readonly Row[],
) {
  return {
    step: rows.find((row) => row.status === "PENDING"),
    previousDeciderIds: rows.flatMap((row) => (row.decidedById ? [row.decidedById] : [])),
  };
}

function assertMayDecide(
  context: WorkContext,
  task: LockedTask,
  step: ApprovalRow,
  previousDeciderIds: string[],
): void {
  const reason = approvalBlockReason(context, {
    step,
    task: accessShape(task),
    submittedById: step.submittedById,
    previousDeciderIds,
  });

  if (reason) {
    const [code, message] = BLOCK_ERRORS[reason];
    throw denied(code, message);
  }
}

export async function startReview(
  taskId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.review");

  await withLockedTask(taskId, context, async (tx, task) => {
    if (task.status !== "SUBMITTED") throw invalidStatus();

    const { step, previousDeciderIds } = pendingStep(await loadRound(tx, task));
    if (!step) throw invalidStatus();
    assertMayDecide(context, task, step, previousDeciderIds);

    await changeStatus(tx, task, "REVIEWING", actor);
  });
}

export interface DecisionInput {
  /** The step the reviewer was looking at; guards against stale screens. */
  approvalId: string;
  decision: "APPROVE" | "RETURN";
  comment?: string;
}

export async function decideApproval(
  taskId: string,
  input: DecisionInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.review");

  await withLockedTask(taskId, context, async (tx, task) => {
    if (!REVIEW_TASK_STATUSES.includes(task.status)) throw invalidStatus();

    const rows = await loadRound(tx, task);
    const { step, previousDeciderIds } = pendingStep(rows);
    if (!step || step.id !== input.approvalId) {
      throw conflict("STALE_APPROVAL", "ขั้นตอนนี้เปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่");
    }
    assertMayDecide(context, task, step, previousDeciderIds);

    const comment =
      input.decision === "RETURN"
        ? requireText(input.comment, "COMMENT_REQUIRED", "กรุณาระบุสิ่งที่ต้องแก้ไข")
        : input.comment?.trim() || null;

    if (task.status === "SUBMITTED") await changeStatus(tx, task, "REVIEWING", actor);

    const decidedAt = new Date();
    await tx.taskApproval.update({
      where: { id: step.id },
      data: {
        status: input.decision === "APPROVE" ? "APPROVED" : "RETURNED",
        decidedById: actor.actorUserId,
        decidedAt,
        comment,
      },
    });
    await auditTask(
      tx,
      actor,
      input.decision === "APPROVE" ? "work.task.approved" : "work.task.returned",
      taskId,
      { round: step.round, stepOrder: step.stepOrder, stepName: step.stepName },
    );

    if (input.decision === "RETURN") {
      await tx.taskApproval.updateMany({
        where: { taskId, round: step.round, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      await changeStatus(tx, task, "REVISION_REQUIRED", actor, { note: comment ?? undefined });
      return;
    }

    const remaining = rows.some((row) => row.status === "PENDING" && row.id !== step.id);
    if (!remaining) {
      await changeStatus(tx, task, "COMPLETED", actor, {
        note: comment ?? undefined,
        data: { completedAt: decidedAt, completedById: actor.actorUserId },
      });
    } else {
      await notifyTaskReviewers(tx, taskId, actor.actorUserId);
    }
  });
}

/** Tasks whose current approval step this user may decide now. */
export async function listReviewQueue(context: WorkContext) {
  if (!can(context, "work.tasks.review")) return [];

  const tasks = await prisma.task.findMany({
    where: { AND: [visibleTaskWhere(context), { status: { in: [...REVIEW_TASK_STATUSES] } }] },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { taskNo: "asc" }],
    include: {
      assignees: { where: { removedAt: null } },
      approvals: { orderBy: [{ round: "asc" }, { stepOrder: "asc" }] },
    },
  });

  return tasks.flatMap((task) => {
    const { step, previousDeciderIds } = pendingStep(
      task.approvals.filter((row) => row.round === task.submissionRound),
    );
    if (!step) return [];

    const blocked = approvalBlockReason(context, {
      step,
      task: accessShape(task),
      submittedById: step.submittedById,
      previousDeciderIds,
    });

    return blocked
      ? []
      : [
          {
            id: task.id,
            taskNo: task.taskNo,
            title: task.title,
            status: task.status,
            priority: task.priority,
            dueDate: task.dueDate,
            submittedAt: step.submittedAt,
            stepName: step.stepName,
          },
        ];
  });
}
