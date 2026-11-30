"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formString } from "@/modules/identity/actions/action-helpers";
import {
  createSchedule,
  recordOccurrence,
  skipOccurrence,
  updateSchedule,
} from "@/modules/calendar/maintenance-schedule-service";
import {
  maintenanceTargetSchema,
  occurrenceSchema,
  scheduleChangeSchema,
  scheduleSchema,
  skipSchema,
} from "@/modules/calendar/schemas";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
} from "@/modules/work-management/actions/helpers";

const MANAGE = "maintenance.schedules.manage";
const PERFORM = "maintenance.schedules.perform";

const DETAIL_KEYS = ["title", "description", "assigneePersonnelId", "endDate"] as const;

const paths = (scheduleId: string) => () => [
  `/maintenance/schedules/${scheduleId}`,
  "/maintenance/schedules",
  "/calendar",
];

export async function createScheduleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return createAndOpen(
    "ไม่สามารถสร้างแผนบำรุงรักษาได้",
    { list: "/maintenance/schedules", detail: (id) => `/maintenance/schedules/${id}` },
    async () => {
      const { actor, context } = await workRequest(MANAGE);
      const input = parseInput(
        scheduleSchema,
        formFields(formData, [...DETAIL_KEYS, "intervalValue", "intervalUnit", "firstDueDate"]),
      );
      const target = parseInput(maintenanceTargetSchema, formString(formData, "target"));
      return createSchedule({ ...input, ...target }, actor, context);
    },
  );
}

export async function updateScheduleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const scheduleId = formString(formData, "scheduleId");

  return performAction(
    { success: "บันทึกแผนแล้ว", failure: "ไม่สามารถบันทึกแผนได้", paths: paths(scheduleId) },
    async () => {
      const { actor, context } = await workRequest(MANAGE);
      const input = parseInput(scheduleChangeSchema, formFields(formData, DETAIL_KEYS));
      await updateSchedule(requireId(formData, "scheduleId"), input, actor, context);
    },
  );
}

export async function recordOccurrenceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const scheduleId = formString(formData, "scheduleId");

  return performAction(
    {
      success: "บันทึกผลบำรุงรักษาแล้ว",
      failure: "ไม่สามารถบันทึกผลได้",
      paths: paths(scheduleId),
    },
    async () => {
      const { actor, context } = await workRequest(PERFORM, MANAGE);
      const input = parseInput(
        occurrenceSchema,
        formFields(formData, ["dueDate", "completedOn", "result", "cost"]),
      );
      await recordOccurrence(requireId(formData, "scheduleId"), input, actor, context);
    },
  );
}

export async function skipOccurrenceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const scheduleId = formString(formData, "scheduleId");

  return performAction(
    { success: "ข้ามรอบแล้ว", failure: "ไม่สามารถข้ามรอบได้", paths: paths(scheduleId) },
    async () => {
      const { actor, context } = await workRequest(MANAGE);
      const input = parseInput(skipSchema, formFields(formData, ["dueDate", "reason"]));
      await skipOccurrence(requireId(formData, "scheduleId"), input, actor, context);
    },
  );
}
