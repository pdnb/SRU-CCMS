"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/modules/identity/action-state";
import { formString, toActionError } from "@/modules/identity/actions/action-helpers";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
} from "@/modules/work-management/actions/helpers";
import {
  createProject,
  setProjectStatus,
  updateProject,
} from "@/modules/work-management/project-service";
import {
  projectSchema,
  projectStatusSchema,
  workPlanSchema,
  workPlanStatusSchema,
} from "@/modules/work-management/schemas";
import {
  createWorkPlan,
  setWorkPlanStatus,
  updateWorkPlan,
} from "@/modules/work-management/work-plan-service";

const pick = (formData: FormData, keys: string[]) =>
  Object.fromEntries(keys.map((key) => [key, formString(formData, key)]));

const PLAN_KEYS = ["code", "name", "description", "fiscalYearId", "departmentId"];
const PROJECT_KEYS = [
  "code",
  "name",
  "description",
  "departmentId",
  "workPlanId",
  "managerPersonnelId",
  "startDate",
  "endDate",
];

const onRecord = (base: string, id: string, success: string, failure: string) => ({
  success,
  failure,
  paths: () => [`${base}/${id}`, base],
});

export async function createWorkPlanAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let planId: string;

  try {
    const { actor, context } = await workRequest("work.plans.manage");
    const input = parseInput(workPlanSchema, pick(formData, PLAN_KEYS));
    planId = await createWorkPlan(input, actor, context);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างแผนงานได้");
  }

  revalidatePath("/work/plans");
  redirect(`/work/plans/${planId}?created=1`);
}

export async function updateWorkPlanAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = formString(formData, "planId");

  return performAction(
    onRecord("/work/plans", id, "บันทึกแผนงานแล้ว", "ไม่สามารถแก้ไขแผนงานได้"),
    async () => {
      const { actor, context } = await workRequest("work.plans.manage");
      const planId = requireId(formData, "planId");
      const input = parseInput(workPlanSchema, pick(formData, PLAN_KEYS));
      await updateWorkPlan(planId, input, actor, context);
    },
  );
}

export async function setWorkPlanStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = formString(formData, "planId");

  return performAction(
    onRecord("/work/plans", id, "เปลี่ยนสถานะแผนงานแล้ว", "ไม่สามารถเปลี่ยนสถานะได้"),
    async () => {
      const { actor, context } = await workRequest("work.plans.manage");
      const planId = requireId(formData, "planId");
      const status = parseInput(workPlanStatusSchema, formString(formData, "status"));
      await setWorkPlanStatus(planId, status, actor, context);
    },
  );
}

export async function createProjectAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let projectId: string;

  try {
    const { actor, context } = await workRequest("work.projects.manage");
    const input = parseInput(projectSchema, pick(formData, PROJECT_KEYS));
    projectId = await createProject(input, actor, context);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างโครงการได้");
  }

  revalidatePath("/work/projects");
  redirect(`/work/projects/${projectId}?created=1`);
}

export async function updateProjectAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = formString(formData, "projectId");

  return performAction(
    onRecord("/work/projects", id, "บันทึกโครงการแล้ว", "ไม่สามารถแก้ไขโครงการได้"),
    async () => {
      const { actor, context } = await workRequest("work.projects.manage");
      const projectId = requireId(formData, "projectId");
      const input = parseInput(projectSchema, pick(formData, PROJECT_KEYS));
      await updateProject(projectId, input, actor, context);
    },
  );
}

export async function setProjectStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = formString(formData, "projectId");

  return performAction(
    onRecord("/work/projects", id, "เปลี่ยนสถานะโครงการแล้ว", "ไม่สามารถเปลี่ยนสถานะได้"),
    async () => {
      const { actor, context } = await workRequest("work.projects.manage");
      const projectId = requireId(formData, "projectId");
      const status = parseInput(projectStatusSchema, formString(formData, "status"));
      await setProjectStatus(projectId, status, actor, context);
    },
  );
}
