"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formString } from "@/modules/identity/actions/action-helpers";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
} from "@/modules/work-management/actions/helpers";
import { decideApproval, startReview } from "@/modules/work-management/approval-service";
import { deleteAttachment } from "@/modules/work-management/attachment-service";
import { addComment } from "@/modules/work-management/comment-service";
import { decisionSchema, progressSchema } from "@/modules/work-management/schemas";
import {
  pauseTask,
  reportProgress,
  startTask,
  submitTask,
} from "@/modules/work-management/task-execution-service";

const onTask = (formData: FormData, success: string, failure: string) => ({
  success,
  failure,
  paths: () => [`/work/tasks/${formString(formData, "taskId")}`, "/work/tasks", "/work/dashboard"],
});

export async function startTaskAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(onTask(formData, "เริ่มดำเนินการแล้ว", "ไม่สามารถเริ่มงานได้"), async () => {
    const { actor, context } = await workRequest("work.tasks.report");
    await startTask(requireId(formData, "taskId"), actor, context);
  });
}

export async function pauseTaskAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(onTask(formData, "บันทึกสถานะรอแล้ว", "ไม่สามารถพักงานได้"), async () => {
    const { actor, context } = await workRequest("work.tasks.report");
    const taskId = requireId(formData, "taskId");
    await pauseTask(taskId, formString(formData, "reason"), actor, context);
  });
}

export async function reportProgressAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    onTask(formData, "บันทึกความคืบหน้าแล้ว", "ไม่สามารถรายงานความคืบหน้าได้"),
    async () => {
      const { actor, context } = await workRequest("work.tasks.report");
      const taskId = requireId(formData, "taskId");
      const input = parseInput(progressSchema, {
        progress: formString(formData, "progress") || undefined,
        note: formString(formData, "note"),
      });
      await reportProgress(taskId, input, actor, context);
    },
  );
}

export async function submitTaskAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(onTask(formData, "ส่งงานให้ตรวจแล้ว", "ไม่สามารถส่งงานได้"), async () => {
    const { actor, context } = await workRequest("work.tasks.report");
    const taskId = requireId(formData, "taskId");
    await submitTask(taskId, { note: formString(formData, "note") }, actor, context);
  });
}

export async function addCommentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    onTask(formData, "บันทึกความคิดเห็นแล้ว", "ไม่สามารถบันทึกความคิดเห็นได้"),
    async () => {
      const { actor, context } = await workRequest("work.tasks.comment");
      const taskId = requireId(formData, "taskId");
      await addComment(taskId, formString(formData, "body"), actor, context);
    },
  );
}

export async function startReviewAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(onTask(formData, "เริ่มตรวจงานแล้ว", "ไม่สามารถเริ่มตรวจได้"), async () => {
    const { actor, context } = await workRequest("work.tasks.review");
    await startReview(requireId(formData, "taskId"), actor, context);
  });
}

export async function decideApprovalAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    onTask(formData, "บันทึกผลการตรวจแล้ว", "ไม่สามารถบันทึกผลการตรวจได้"),
    async () => {
      const { actor, context } = await workRequest("work.tasks.review");
      const taskId = requireId(formData, "taskId");
      const input = parseInput(decisionSchema, {
        approvalId: formString(formData, "approvalId"),
        decision: formString(formData, "decision"),
        comment: formString(formData, "comment"),
      });
      await decideApproval(taskId, input, actor, context);
    },
  );
}

export async function deleteAttachmentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(onTask(formData, "ลบไฟล์แนบแล้ว", "ไม่สามารถลบไฟล์แนบได้"), async () => {
    // The service allows the uploader, or whoever manages the task.
    const { actor, context } = await workRequest("work.tasks.report", "work.tasks.update");
    await deleteAttachment(requireId(formData, "attachmentId"), actor, context);
  });
}
