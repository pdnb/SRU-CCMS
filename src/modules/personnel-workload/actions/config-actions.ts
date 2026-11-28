"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString } from "@/modules/identity/actions/action-helpers";
import {
  saveWorkloadCategory,
  saveWorkloadGroup,
  saveWorkloadItem,
  saveWorkloadPeriod,
  setWorkloadPeriodStatus,
} from "@/modules/personnel-workload/config-service";
import {
  periodStatusSchema,
  workloadCategorySchema,
  workloadGroupSchema,
  workloadItemSchema,
  workloadPeriodSchema,
} from "@/modules/personnel-workload/schemas";
import { formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";

function onSettings(
  success: string,
  failure: string,
  run: (request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  return performAction(
    { success, failure, paths: () => ["/workload/settings", "/workload/records"] },
    async () => run(await workRequest("workload.config.manage")),
  );
}

/** Present when an existing row is being edited. */
const existingId = (formData: FormData): string | undefined =>
  formString(formData, "id") ? requireId(formData, "id") : undefined;

const level = (formData: FormData) => ({
  ...formFields(formData, ["code", "name", "sortOrder"]),
  isActive: formBoolean(formData, "isActive"),
});

const SAVED = "บันทึกเกณฑ์ภาระงานแล้ว";
const NOT_SAVED = "ไม่สามารถบันทึกเกณฑ์ภาระงานได้";

export async function saveWorkloadCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings(SAVED, NOT_SAVED, ({ actor, context }) => {
    const input = parseInput(workloadCategorySchema, level(formData));
    return saveWorkloadCategory(input, actor, context, existingId(formData));
  });
}

export async function saveWorkloadGroupAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings(SAVED, NOT_SAVED, ({ actor, context }) => {
    const input = parseInput(workloadGroupSchema, {
      ...level(formData),
      categoryId: formString(formData, "categoryId"),
    });
    return saveWorkloadGroup(input, actor, context, existingId(formData));
  });
}

export async function saveWorkloadItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings(SAVED, NOT_SAVED, ({ actor, context }) => {
    const input = parseInput(workloadItemSchema, {
      ...level(formData),
      ...formFields(formData, [
        "groupId",
        "description",
        "unitName",
        "scorePerUnit",
        "minEvidenceCount",
      ]),
    });
    return saveWorkloadItem(input, actor, context, existingId(formData));
  });
}

export async function saveWorkloadPeriodAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings("บันทึกรอบประเมินแล้ว", "ไม่สามารถบันทึกรอบประเมินได้", ({ actor, context }) => {
    const input = parseInput(
      workloadPeriodSchema,
      formFields(formData, ["code", "name", "fiscalYearId", "startDate", "endDate"]),
    );
    return saveWorkloadPeriod(input, actor, context, existingId(formData));
  });
}

export async function setWorkloadPeriodStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings("เปลี่ยนสถานะรอบประเมินแล้ว", "ไม่สามารถเปลี่ยนสถานะได้", ({ actor, context }) => {
    const periodId = requireId(formData, "periodId");
    const status = parseInput(periodStatusSchema, formString(formData, "status"));
    return setWorkloadPeriodStatus(periodId, status, actor, context);
  });
}
