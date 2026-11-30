"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString } from "@/modules/identity/actions/action-helpers";
import type { PermissionCode } from "@/modules/identity/permissions";
import {
  saveKpiCategory,
  saveKpiDefinition,
  saveKpiPeriod,
  setKpiPeriodStatus,
} from "@/modules/kpi/config-service";
import { confirmResult, recordResult, reopenResult } from "@/modules/kpi/result-service";
import {
  kpiCategorySchema,
  kpiDefinitionSchema,
  kpiPeriodSchema,
  kpiPeriodStatusSchema,
  kpiResultSchema,
  kpiTargetChangeSchema,
  kpiTargetSchema,
} from "@/modules/kpi/schemas";
import { saveTarget } from "@/modules/kpi/target-service";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";

const CONFIG = "kpi.config.manage";
const TARGETS = "kpi.targets.manage";

function onSettings(
  success: string,
  failure: string,
  run: (request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  return performAction(
    { success, failure, paths: () => ["/kpi/settings", "/kpi/targets"] },
    async () => run(await workRequest(CONFIG)),
  );
}

/** A change that stays on the target page. */
function onTarget(
  formData: FormData,
  permission: PermissionCode,
  success: string,
  failure: string,
  run: (request: WorkRequest, targetId: string) => Promise<unknown>,
): Promise<ActionState> {
  const id = formString(formData, "targetId");

  return performAction(
    {
      success,
      failure,
      paths: () => [`/kpi/targets/${id}`, "/kpi/targets", "/reports/executive"],
    },
    async () => {
      const request = await workRequest(permission);
      return run(request, requireId(formData, "targetId"));
    },
  );
}

/** Present when an existing row is being edited. */
const existingId = (formData: FormData): string | undefined =>
  formString(formData, "id") ? requireId(formData, "id") : undefined;

const SAVED = "บันทึกการตั้งค่า KPI แล้ว";
const NOT_SAVED = "ไม่สามารถบันทึกการตั้งค่า KPI ได้";

export async function saveKpiCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings(SAVED, NOT_SAVED, ({ actor, context }) => {
    const input = parseInput(kpiCategorySchema, {
      ...formFields(formData, ["code", "name", "sortOrder"]),
      isActive: formBoolean(formData, "isActive"),
    });
    return saveKpiCategory(input, actor, context, existingId(formData));
  });
}

export async function saveKpiDefinitionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings(SAVED, NOT_SAVED, ({ actor, context }) => {
    const input = parseInput(kpiDefinitionSchema, {
      ...formFields(formData, [
        "code",
        "name",
        "description",
        "categoryId",
        "unitName",
        "direction",
        "dataSource",
      ]),
      isActive: formBoolean(formData, "isActive"),
    });
    return saveKpiDefinition(input, actor, context, existingId(formData));
  });
}

export async function saveKpiPeriodAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings(SAVED, NOT_SAVED, ({ actor, context }) => {
    const input = parseInput(
      kpiPeriodSchema,
      formFields(formData, ["code", "name", "fiscalYearId", "startDate", "endDate"]),
    );
    return saveKpiPeriod(input, actor, context, existingId(formData));
  });
}

export async function setKpiPeriodStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onSettings("เปลี่ยนสถานะรอบแล้ว", "ไม่สามารถเปลี่ยนสถานะรอบได้", ({ actor, context }) => {
    const periodId = requireId(formData, "periodId");
    const status = parseInput(kpiPeriodStatusSchema, formString(formData, "status"));
    return setKpiPeriodStatus(periodId, status, actor, context);
  });
}

export async function createTargetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return createAndOpen(
    "ไม่สามารถกำหนดค่าเป้าหมายได้",
    { list: "/kpi/targets", detail: (id) => `/kpi/targets/${id}` },
    async () => {
      const { actor, context } = await workRequest(TARGETS);
      const input = parseInput(
        kpiTargetSchema,
        formFields(formData, [
          "definitionId",
          "periodId",
          "departmentId",
          "targetValue",
          "warningValue",
          "note",
        ]),
      );
      return saveTarget(input, actor, context);
    },
  );
}

export async function updateTargetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTarget(
    formData,
    TARGETS,
    "บันทึกค่าเป้าหมายแล้ว",
    "ไม่สามารถบันทึกค่าเป้าหมายได้",
    ({ actor, context }, targetId) => {
      const values = parseInput(
        kpiTargetChangeSchema,
        formFields(formData, ["targetValue", "warningValue", "note"]),
      );
      return saveTarget(values, actor, context, targetId);
    },
  );
}

export async function recordResultAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTarget(
    formData,
    "kpi.results.record",
    "บันทึกผลแล้ว",
    "ไม่สามารถบันทึกผลได้",
    ({ actor, context }, targetId) => {
      const input = parseInput(kpiResultSchema, formFields(formData, ["actualValue", "note"]));
      return recordResult(targetId, input, actor, context);
    },
  );
}

export async function confirmResultAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTarget(
    formData,
    "kpi.results.confirm",
    "ยืนยันผลแล้ว",
    "ไม่สามารถยืนยันผลได้",
    ({ actor, context }, targetId) => confirmResult(targetId, actor, context),
  );
}

export async function reopenResultAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onTarget(
    formData,
    "kpi.results.confirm",
    "เปิดผลกลับเพื่อแก้ไขแล้ว",
    "ไม่สามารถเปิดผลกลับได้",
    ({ actor, context }, targetId) =>
      reopenResult(targetId, formString(formData, "reason"), actor, context),
  );
}
