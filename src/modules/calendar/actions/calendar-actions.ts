"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString } from "@/modules/identity/actions/action-helpers";
import { cancelDuty, createDuty } from "@/modules/calendar/duty-service";
import { cancelEvent, createEvent, updateEvent } from "@/modules/calendar/event-service";
import { dutySchema, eventSchema } from "@/modules/calendar/schemas";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
} from "@/modules/work-management/actions/helpers";

const EVENTS = "calendar.events.manage";
const DUTIES = "calendar.duties.manage";

const readEvent = (formData: FormData) =>
  parseInput(eventSchema, {
    ...formFields(formData, [
      "title",
      "description",
      "category",
      "visibility",
      "departmentId",
      "startsAt",
      "endsAt",
      "location",
    ]),
    allDay: formBoolean(formData, "allDay"),
  });

const eventPaths = (eventId: string) => () => ["/calendar", `/calendar/events/${eventId}`];

export async function createEventAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return createAndOpen(
    "ไม่สามารถสร้างกิจกรรมได้",
    { list: "/calendar", detail: (id) => `/calendar/events/${id}` },
    async () => {
      const { actor, context } = await workRequest(EVENTS);
      return createEvent(readEvent(formData), actor, context);
    },
  );
}

export async function updateEventAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const eventId = formString(formData, "eventId");

  return performAction(
    { success: "บันทึกกิจกรรมแล้ว", failure: "ไม่สามารถบันทึกกิจกรรมได้", paths: eventPaths(eventId) },
    async () => {
      const { actor, context } = await workRequest(EVENTS);
      await updateEvent(requireId(formData, "eventId"), readEvent(formData), actor, context);
    },
  );
}

export async function cancelEventAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const eventId = formString(formData, "eventId");

  return performAction(
    { success: "ยกเลิกกิจกรรมแล้ว", failure: "ไม่สามารถยกเลิกกิจกรรมได้", paths: eventPaths(eventId) },
    async () => {
      const { actor, context } = await workRequest(EVENTS);
      await cancelEvent(
        requireId(formData, "eventId"),
        formString(formData, "reason"),
        actor,
        context,
      );
    },
  );
}

export async function createDutyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "จัดเวรแล้ว",
      failure: "ไม่สามารถจัดเวรได้",
      paths: () => ["/calendar", "/calendar/duties"],
    },
    async () => {
      const { actor, context } = await workRequest(DUTIES);
      const input = parseInput(
        dutySchema,
        formFields(formData, ["personnelId", "type", "startsAt", "endsAt", "location", "note"]),
      );
      await createDuty(input, actor, context);
    },
  );
}

export async function cancelDutyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "ยกเลิกเวรแล้ว",
      failure: "ไม่สามารถยกเลิกเวรได้",
      paths: () => ["/calendar", "/calendar/duties"],
    },
    async () => {
      const { actor, context } = await workRequest(DUTIES);
      await cancelDuty(
        requireId(formData, "dutyId"),
        formString(formData, "reason"),
        actor,
        context,
      );
    },
  );
}
