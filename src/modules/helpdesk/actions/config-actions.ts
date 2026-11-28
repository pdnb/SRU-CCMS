"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString } from "@/modules/identity/actions/action-helpers";
import { saveSlaPolicy, saveTicketCategory } from "@/modules/helpdesk/config-service";
import { slaPolicySchema, ticketCategorySchema } from "@/modules/helpdesk/schemas";
import { formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
} from "@/modules/work-management/actions/helpers";

const optionalRecordId = (formData: FormData) =>
  formString(formData, "id") ? requireId(formData, "id") : null;

export async function saveTicketCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "บันทึกหมวดหมู่แล้ว",
      failure: "ไม่สามารถบันทึกหมวดหมู่ได้",
      paths: () => ["/helpdesk/settings"],
    },
    async () => {
      const { actor, context } = await workRequest("helpdesk.config.manage");
      const input = parseInput(ticketCategorySchema, {
        ...formFields(formData, ["code", "name", "description", "departmentId", "teamId"]),
        isActive: formBoolean(formData, "isActive"),
      });
      await saveTicketCategory(optionalRecordId(formData), input, actor, context);
    },
  );
}

export async function saveSlaPolicyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "บันทึกนโยบาย SLA แล้ว",
      failure: "ไม่สามารถบันทึกนโยบาย SLA ได้",
      paths: () => ["/helpdesk/settings"],
    },
    async () => {
      const { actor, context } = await workRequest("helpdesk.config.manage");
      const input = parseInput(slaPolicySchema, {
        ...formFields(formData, [
          "name",
          "priority",
          "categoryId",
          "responseMinutes",
          "resolutionMinutes",
        ]),
        isActive: formBoolean(formData, "isActive"),
      });
      await saveSlaPolicy(optionalRecordId(formData), input, actor, context);
    },
  );
}
