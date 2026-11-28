"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formString } from "@/modules/identity/actions/action-helpers";
import {
  addMilestone,
  removeMilestone,
  saveProjectResult,
  setProjectObjective,
  updateMilestone,
} from "@/modules/project-budget/project-planning-service";
import {
  milestoneSchema,
  objectiveSchema,
  projectResultSchema,
} from "@/modules/project-budget/schemas";
import { formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";

function onProject(
  formData: FormData,
  success: string,
  failure: string,
  run: (request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  const projectId = formString(formData, "projectId");

  return performAction(
    { success, failure, paths: () => [`/work/projects/${projectId}`] },
    async () => run(await workRequest("work.projects.manage")),
  );
}

export async function setProjectObjectiveAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onProject(
    formData,
    "บันทึกวัตถุประสงค์แล้ว",
    "ไม่สามารถบันทึกวัตถุประสงค์ได้",
    ({ actor, context }) => {
      const projectId = requireId(formData, "projectId");
      const objective = parseInput(objectiveSchema, formString(formData, "objective"));
      return setProjectObjective(projectId, objective, actor, context);
    },
  );
}

export async function addMilestoneAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onProject(formData, "เพิ่มเป้าหมายแล้ว", "ไม่สามารถเพิ่มเป้าหมายได้", ({ actor, context }) => {
    const projectId = requireId(formData, "projectId");
    const input = parseInput(milestoneSchema, formFields(formData, ["name", "dueDate"]));
    return addMilestone(projectId, input, actor, context);
  });
}

export async function updateMilestoneAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onProject(formData, "บันทึกเป้าหมายแล้ว", "ไม่สามารถแก้ไขเป้าหมายได้", ({ actor, context }) => {
    const milestoneId = requireId(formData, "milestoneId");
    const input = parseInput(
      milestoneSchema,
      formFields(formData, ["name", "dueDate", "completedOn"]),
    );
    return updateMilestone(milestoneId, input, actor, context);
  });
}

export async function removeMilestoneAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onProject(formData, "ลบเป้าหมายแล้ว", "ไม่สามารถลบเป้าหมายได้", ({ actor, context }) =>
    removeMilestone(requireId(formData, "milestoneId"), actor, context),
  );
}

export async function saveProjectResultAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onProject(
    formData,
    "บันทึกผลโครงการแล้ว",
    "ไม่สามารถบันทึกผลโครงการได้",
    ({ actor, context }) => {
      const projectId = requireId(formData, "projectId");
      const input = parseInput(
        projectResultSchema,
        formFields(formData, ["summary", "outputs", "problems", "recommendations"]),
      );
      return saveProjectResult(projectId, input, actor, context);
    },
  );
}
