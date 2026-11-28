"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString } from "@/modules/identity/actions/action-helpers";
import type { PermissionCode } from "@/modules/identity/permissions";
import { deleteTicketAttachment } from "@/modules/helpdesk/attachment-service";
import { confirmSchema, reclassifySchema, ticketCreateSchema } from "@/modules/helpdesk/schemas";
import {
  addTicketComment,
  assignTicket,
  cancelTicket,
  closeWithoutConfirmation,
  confirmTicket,
  createTicket,
  escalateTicket,
  pauseTicket,
  reclassifyTicket,
  rejectResolution,
  resolveTicket,
  resumeTicket,
  startTicket,
} from "@/modules/helpdesk/ticket-service";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";

type Permissions = [PermissionCode, ...PermissionCode[]];

/** Actions open to whoever takes part in a ticket; the service decides who may. */
const PARTICIPANT: Permissions = [
  "helpdesk.tickets.create",
  "helpdesk.tickets.work",
  "helpdesk.tickets.manage",
];

/** Authenticates first, then reads the ticket id, then runs the service call. */
function onTicket(
  formData: FormData,
  permissions: Permissions,
  messages: { success: string; failure: string },
  run: (ticketId: string, request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  const ticketId = formString(formData, "ticketId");

  return performAction(
    {
      ...messages,
      paths: () => [`/helpdesk/tickets/${ticketId}`, "/helpdesk/tickets"],
    },
    async () => {
      const request = await workRequest(...permissions);
      await run(requireId(formData, "ticketId"), request);
    },
  );
}

export async function createTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return createAndOpen(
    "ไม่สามารถแจ้งเรื่องได้",
    { list: "/helpdesk/tickets", detail: (id) => `/helpdesk/tickets/${id}?created=1` },
    async () => {
      const { actor, context } = await workRequest("helpdesk.tickets.create");
      const input = parseInput(
        ticketCreateSchema,
        formFields(formData, [
          "title",
          "description",
          "categoryId",
          "priority",
          "assetId",
          "contactName",
          "contactPhone",
          "location",
        ]),
      );
      return createTicket(input, actor, context);
    },
  );
}

export async function assignTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.manage"],
    { success: "มอบหมายเรื่องแล้ว", failure: "ไม่สามารถมอบหมายได้" },
    (id, { actor, context }) =>
      assignTicket(
        id,
        {
          personnelId: requireId(formData, "personnelId"),
          note: formString(formData, "note").trim().slice(0, 500) || undefined,
        },
        actor,
        context,
      ),
  );
}

export async function startTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.work"],
    { success: "เริ่มดำเนินการแล้ว", failure: "ไม่สามารถเริ่มดำเนินการได้" },
    (id, { actor, context }) => startTicket(id, actor, context),
  );
}

export async function pauseTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.work"],
    { success: "บันทึกสถานะรอแล้ว", failure: "ไม่สามารถพักเรื่องได้" },
    (id, { actor, context }) => pauseTicket(id, formString(formData, "reason"), actor, context),
  );
}

export async function resumeTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.work"],
    { success: "กลับมาดำเนินการแล้ว", failure: "ไม่สามารถดำเนินการต่อได้" },
    (id, { actor, context }) => resumeTicket(id, actor, context),
  );
}

export async function resolveTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.work"],
    { success: "บันทึกการแก้ไขแล้ว รอผู้แจ้งยืนยัน", failure: "ไม่สามารถบันทึกการแก้ไขได้" },
    (id, { actor, context }) =>
      resolveTicket(id, formString(formData, "resolution"), actor, context),
  );
}

export async function confirmTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    PARTICIPANT,
    { success: "ยืนยันปิดเรื่องแล้ว ขอบคุณสำหรับการประเมิน", failure: "ไม่สามารถยืนยันได้" },
    (id, { actor, context }) =>
      confirmTicket(
        id,
        parseInput(confirmSchema, formFields(formData, ["rating", "comment"])),
        actor,
        context,
      ),
  );
}

export async function rejectResolutionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    PARTICIPANT,
    { success: "ส่งเรื่องกลับให้ดำเนินการต่อแล้ว", failure: "ไม่สามารถส่งกลับได้" },
    (id, { actor, context }) =>
      rejectResolution(id, formString(formData, "reason"), actor, context),
  );
}

export async function closeWithoutConfirmationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.manage"],
    { success: "ปิดเรื่องแล้ว", failure: "ไม่สามารถปิดเรื่องได้" },
    (id, { actor, context }) =>
      closeWithoutConfirmation(id, formString(formData, "reason"), actor, context),
  );
}

export async function cancelTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.create", "helpdesk.tickets.manage"],
    { success: "ยกเลิกเรื่องแล้ว", failure: "ไม่สามารถยกเลิกได้" },
    (id, { actor, context }) => cancelTicket(id, formString(formData, "reason"), actor, context),
  );
}

export async function escalateTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.work", "helpdesk.tickets.manage"],
    { success: "ยกระดับเรื่องแล้ว", failure: "ไม่สามารถยกระดับได้" },
    (id, { actor, context }) => escalateTicket(id, formString(formData, "reason"), actor, context),
  );
}

export async function reclassifyTicketAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    ["helpdesk.tickets.manage"],
    { success: "บันทึกการจัดประเภทแล้ว", failure: "ไม่สามารถจัดประเภทใหม่ได้" },
    (id, { actor, context }) =>
      reclassifyTicket(
        id,
        parseInput(reclassifySchema, formFields(formData, ["categoryId", "priority", "reason"])),
        actor,
        context,
      ),
  );
}

export async function addTicketCommentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    PARTICIPANT,
    { success: "บันทึกข้อความแล้ว", failure: "ไม่สามารถบันทึกข้อความได้" },
    (id, { actor, context }) =>
      addTicketComment(
        id,
        { body: formString(formData, "body"), isInternal: formBoolean(formData, "isInternal") },
        actor,
        context,
      ),
  );
}

export async function deleteTicketAttachmentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTicket(
    formData,
    PARTICIPANT,
    { success: "ลบไฟล์แนบแล้ว", failure: "ไม่สามารถลบไฟล์ได้" },
    (_id, { actor, context }) =>
      deleteTicketAttachment(requireId(formData, "attachmentId"), actor, context),
  );
}
