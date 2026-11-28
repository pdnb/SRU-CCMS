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
import {
  assigneesSchema,
  taskCreateSchema,
  taskUpdateSchema,
} from "@/modules/work-management/schemas";
import {
  addDependency,
  cancelTask,
  createTask,
  publishTask,
  removeDependency,
  setAssignees,
  updateTask,
} from "@/modules/work-management/task-service";

const taskPaths = (taskId: string) => [`/work/tasks/${taskId}`, "/work/tasks", "/work/dashboard"];

function taskFields(formData: FormData) {
  return Object.fromEntries(
    [
      "title",
      "description",
      "departmentId",
      "teamId",
      "projectId",
      "priority",
      "startDate",
      "dueDate",
      "minEvidenceCount",
      "approvalWorkflowId",
    ].map((key) => [key, formString(formData, key)]),
  );
}

/** The primary person is always also an assignee. */
function assigneeFields(formData: FormData) {
  const primaryId = formString(formData, "primaryId");
  const others = formData.getAll("assigneeIds").filter((value) => typeof value === "string");

  return { primaryId, assigneeIds: [...new Set([primaryId, ...others].filter(Boolean))] };
}

export async function createTaskAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let taskId: string;

  try {
    const { actor, context } = await workRequest("work.tasks.create");
    const input = parseInput(taskCreateSchema, {
      ...taskFields(formData),
      ...assigneeFields(formData),
      asDraft: formBoolean(formData, "asDraft"),
    });
    taskId = await createTask(input, actor, context);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างงานได้");
  }

  revalidatePath("/work/tasks");
  redirect(`/work/tasks/${taskId}?created=1`);
}

export async function updateTaskAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const taskId = formString(formData, "taskId");

  return performAction(
    {
      success: "บันทึกรายละเอียดงานแล้ว",
      failure: "ไม่สามารถแก้ไขงานได้",
      paths: () => taskPaths(taskId),
    },
    async () => {
      const { actor, context } = await workRequest("work.tasks.update");
      const id = requireId(formData, "taskId");
      const input = parseInput(taskUpdateSchema, taskFields(formData));
      await updateTask(id, input, actor, context);
    },
  );
}

export async function publishTaskAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const taskId = formString(formData, "taskId");

  return performAction(
    {
      success: "เผยแพร่งานแล้ว",
      failure: "ไม่สามารถเผยแพร่งานได้",
      paths: () => taskPaths(taskId),
    },
    async () => {
      const { actor, context } = await workRequest("work.tasks.update");
      await publishTask(requireId(formData, "taskId"), actor, context);
    },
  );
}

export async function setAssigneesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const taskId = formString(formData, "taskId");

  return performAction(
    {
      success: "บันทึกผู้รับผิดชอบแล้ว",
      failure: "ไม่สามารถมอบหมายงานได้",
      paths: () => taskPaths(taskId),
    },
    async () => {
      const { actor, context } = await workRequest("work.tasks.assign");
      const id = requireId(formData, "taskId");
      const raw = assigneeFields(formData);
      await setAssignees(id, parseInput(assigneesSchema, raw), actor, context);
    },
  );
}

export async function cancelTaskAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const taskId = formString(formData, "taskId");

  return performAction(
    { success: "ยกเลิกงานแล้ว", failure: "ไม่สามารถยกเลิกงานได้", paths: () => taskPaths(taskId) },
    async () => {
      const { actor, context } = await workRequest("work.tasks.update");
      const id = requireId(formData, "taskId");
      await cancelTask(id, formString(formData, "reason"), actor, context);
    },
  );
}

export async function addDependencyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const taskId = formString(formData, "taskId");

  return performAction(
    {
      success: "เพิ่มงานที่ต้องทำก่อนแล้ว",
      failure: "ไม่สามารถเพิ่มงานที่ต้องทำก่อนได้",
      paths: () => taskPaths(taskId),
    },
    async () => {
      const { actor, context } = await workRequest("work.tasks.update");
      const id = requireId(formData, "taskId");
      await addDependency(id, requireId(formData, "dependsOnTaskId"), actor, context);
    },
  );
}

export async function removeDependencyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const taskId = formString(formData, "taskId");

  return performAction(
    {
      success: "นำงานที่ต้องทำก่อนออกแล้ว",
      failure: "ไม่สามารถนำออกได้",
      paths: () => taskPaths(taskId),
    },
    async () => {
      const { actor, context } = await workRequest("work.tasks.update");
      const id = requireId(formData, "taskId");
      await removeDependency(id, requireId(formData, "dependsOnTaskId"), actor, context);
    },
  );
}
