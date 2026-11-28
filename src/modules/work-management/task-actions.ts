/**
 * Which actions to offer a viewer. UX only: every service re-checks the same
 * rules against locked rows before changing anything.
 */
import type { ApproverType, TaskStatus } from "@/generated/prisma/enums";
import {
  approvalBlockReason,
  can,
  canManageTask,
  isAssignee,
  type TaskAccessShape,
  type WorkContext,
} from "@/modules/work-management/access";
import { canTransition, taskCapabilities } from "@/modules/work-management/task-lifecycle";

export interface TaskActionInput {
  status: TaskStatus;
  access: TaskAccessShape;
  primaryPersonnelId: string | null;
  pendingStep: {
    id: string;
    approverType: ApproverType;
    roleCode: string | null;
    submittedById: string;
  } | null;
  previousDeciderIds: readonly string[];
}

export function taskActions(context: WorkContext, task: TaskActionInput) {
  const capabilities = taskCapabilities(task.status);
  const manages = (permission: "work.tasks.update" | "work.tasks.assign") =>
    canManageTask(context, permission, task.access);
  const works = can(context, "work.tasks.report") && isAssignee(context, task.access);

  const mayDecide =
    task.pendingStep !== null &&
    canTransition(task.status === "SUBMITTED" ? "REVIEWING" : task.status, "COMPLETED") &&
    can(context, "work.tasks.review") &&
    approvalBlockReason(context, {
      step: task.pendingStep,
      task: task.access,
      submittedById: task.pendingStep.submittedById,
      previousDeciderIds: task.previousDeciderIds,
    }) === null;

  return {
    canEdit: capabilities.editable && manages("work.tasks.update"),
    canAssign: capabilities.assignable && manages("work.tasks.assign"),
    canPublish: task.status === "DRAFT" && manages("work.tasks.update"),
    canCancel: capabilities.cancellable && manages("work.tasks.update"),
    canStart: works && canTransition(task.status, "IN_PROGRESS"),
    canPause: works && canTransition(task.status, "WAITING"),
    canReportProgress: works && task.status === "IN_PROGRESS",
    canSubmit:
      works &&
      canTransition(task.status, "SUBMITTED") &&
      task.primaryPersonnelId === context.personnelId,
    canComment: can(context, "work.tasks.comment"),
    canUploadEvidence: capabilities.evidenceMutable && works,
    canUploadGeneral: capabilities.evidenceMutable && (works || manages("work.tasks.update")),
    canStartReview: mayDecide && task.status === "SUBMITTED",
    decisionApprovalId: mayDecide ? task.pendingStep!.id : null,
  };
}

export type TaskActions = ReturnType<typeof taskActions>;
