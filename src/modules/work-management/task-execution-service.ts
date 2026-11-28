import "server-only";
import type { ActorContext } from "@/modules/identity/user-service";
import { isAssignee, type WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  denied,
  invalid,
  invalidStatus,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";
import { canTransition } from "@/modules/work-management/task-lifecycle";
import {
  accessShape,
  auditTask,
  changeStatus,
  withLockedTask,
  type LockedTask,
  type Tx,
} from "@/modules/work-management/task-transaction";

/** Only the people responsible for a task may carry it out. */
function assertAssignee(context: WorkContext, task: LockedTask): void {
  if (!isAssignee(context, accessShape(task))) {
    throw denied("NOT_ASSIGNEE", "เฉพาะผู้รับผิดชอบงานเท่านั้นที่ดำเนินการได้");
  }
}

async function assertDependenciesDone(tx: Tx, taskId: string): Promise<void> {
  const waiting = await tx.taskDependency.findMany({
    where: { taskId, dependsOn: { status: { notIn: ["COMPLETED", "CANCELLED"] } } },
    select: { dependsOn: { select: { taskNo: true } } },
  });

  if (waiting.length > 0) {
    throw conflict(
      "DEPENDENCY_INCOMPLETE",
      `ต้องรอให้งาน ${waiting.map((row) => row.dependsOn.taskNo).join(", ")} เสร็จก่อน`,
    );
  }
}

/** Starts assigned work, resumes paused work, or reopens returned work. */
export async function startTask(
  taskId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.report");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertAssignee(context, task);
    if (!canTransition(task.status, "IN_PROGRESS")) throw invalidStatus();
    if (task.status === "ASSIGNED") await assertDependenciesDone(tx, taskId);

    await changeStatus(tx, task, "IN_PROGRESS", actor);
  });
}

export async function pauseTask(
  taskId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.report");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertAssignee(context, task);
    if (!canTransition(task.status, "WAITING")) throw invalidStatus();
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุสาเหตุที่ต้องรอ");

    await changeStatus(tx, task, "WAITING", actor, { note });
  });
}

export async function reportProgress(
  taskId: string,
  input: { progress: number; note: string },
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.report");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertAssignee(context, task);
    if (task.status !== "IN_PROGRESS") throw invalidStatus();

    if (!Number.isInteger(input.progress) || input.progress < 0 || input.progress > 100) {
      throw invalid("INVALID_PROGRESS", "ความคืบหน้าต้องเป็นจำนวนเต็ม 0–100");
    }
    const note = requireText(input.note, "NOTE_REQUIRED", "กรุณาระบุรายละเอียดความคืบหน้า");

    await tx.task.update({ where: { id: taskId }, data: { progress: input.progress } });
    await tx.taskUpdate.create({
      data: {
        taskId,
        authorId: actor.actorUserId,
        progressBefore: task.progress,
        progressAfter: input.progress,
        note,
      },
    });
    await auditTask(tx, actor, "work.task.progress", taskId, {
      before: task.progress,
      after: input.progress,
    });
  });
}

/**
 * Sends work for review. It never completes the task: the approval steps of the
 * workflow are copied into this submission round and must each be decided.
 */
export async function submitTask(
  taskId: string,
  input: { note?: string },
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.report");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertAssignee(context, task);

    const primary = task.assignees.find((row) => row.isPrimary);
    if (primary?.personnelId !== context.personnelId) {
      throw denied("PRIMARY_ONLY", "เฉพาะผู้รับผิดชอบหลักเท่านั้นที่ส่งงานได้");
    }
    if (!canTransition(task.status, "SUBMITTED")) throw invalidStatus();

    const evidence = await tx.attachment.count({
      where: { taskId, kind: "EVIDENCE", deletedAt: null },
    });
    if (evidence < task.minEvidenceCount) {
      throw invalid(
        "EVIDENCE_REQUIRED",
        `ต้องแนบหลักฐานอย่างน้อย ${task.minEvidenceCount} ไฟล์ก่อนส่งงาน (มีแล้ว ${evidence})`,
      );
    }

    const steps = await tx.approvalWorkflowStep.findMany({
      where: { workflowId: task.approvalWorkflowId },
      orderBy: { stepOrder: "asc" },
      include: { role: { select: { code: true } } },
    });
    if (steps.length === 0) {
      throw conflict("WORKFLOW_UNAVAILABLE", "ขั้นตอนอนุมัติของงานนี้ยังไม่มีผู้ตรวจ");
    }

    const round = task.submissionRound + 1;
    await tx.taskApproval.createMany({
      data: steps.map((step) => ({
        taskId,
        round,
        stepOrder: step.stepOrder,
        stepName: step.name,
        approverType: step.approverType,
        roleCode: step.role?.code ?? null,
        submittedById: actor.actorUserId,
      })),
    });
    await changeStatus(tx, task, "SUBMITTED", actor, {
      note: input.note?.trim() || undefined,
      data: { submissionRound: round, progress: 100 },
    });
  });
}
