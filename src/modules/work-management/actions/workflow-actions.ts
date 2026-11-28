"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString, toActionError } from "@/modules/identity/actions/action-helpers";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
} from "@/modules/work-management/actions/helpers";
import { workflowSchema } from "@/modules/work-management/schemas";
import {
  createWorkflow,
  MAX_APPROVAL_STEPS,
  updateWorkflow,
} from "@/modules/work-management/workflow-service";

/** Reads the numbered step rows; a row without a name is unused. */
function workflowFields(formData: FormData) {
  const steps = Array.from({ length: MAX_APPROVAL_STEPS }, (_, index) => ({
    name: formString(formData, `stepName_${index + 1}`).trim(),
    approverType: formString(formData, `stepType_${index + 1}`),
    roleId: formString(formData, `stepRole_${index + 1}`),
  })).filter((step) => step.name !== "");

  return {
    code: formString(formData, "code"),
    name: formString(formData, "name"),
    description: formString(formData, "description"),
    isActive: formBoolean(formData, "isActive"),
    isDefault: formBoolean(formData, "isDefault"),
    steps,
  };
}

export async function createWorkflowAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let workflowId: string;

  try {
    const { actor, context } = await workRequest("work.workflows.manage");
    const input = parseInput(workflowSchema, workflowFields(formData));
    workflowId = await createWorkflow(input, actor, context);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างขั้นตอนอนุมัติได้");
  }

  revalidatePath("/work/approval-workflows");
  redirect(`/work/approval-workflows/${workflowId}?created=1`);
}

export async function updateWorkflowAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = formString(formData, "workflowId");

  return performAction(
    {
      success: "บันทึกขั้นตอนอนุมัติแล้ว",
      failure: "ไม่สามารถแก้ไขขั้นตอนอนุมัติได้",
      paths: () => [`/work/approval-workflows/${id}`, "/work/approval-workflows"],
    },
    async () => {
      const { actor, context } = await workRequest("work.workflows.manage");
      const workflowId = requireId(formData, "workflowId");
      const input = parseInput(workflowSchema, workflowFields(formData));
      await updateWorkflow(workflowId, input, actor, context);
    },
  );
}
