"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString } from "@/modules/identity/actions/action-helpers";
import type { PermissionCode } from "@/modules/identity/permissions";
import {
  registerAsset,
  setAssetStatus,
  transferAsset,
  updateAsset,
} from "@/modules/asset-management/asset-service";
import {
  cancelAssetMaintenance,
  completeAssetMaintenance,
  openAssetMaintenance,
} from "@/modules/asset-management/maintenance-service";
import { saveAssetCategory, saveAssetLocation } from "@/modules/asset-management/reference-service";
import {
  assetCategorySchema,
  assetCompletionSchema,
  assetLocationSchema,
  assetMaintenanceSchema,
  assetRegisterSchema,
  assetStatusSchema,
  assetTransferSchema,
  assetUpdateSchema,
} from "@/modules/asset-management/schemas";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";

const DETAIL_KEYS = [
  "name",
  "categoryId",
  "propertyNumber",
  "manufacturer",
  "model",
  "serialNumber",
  "specification",
  "purchaseDate",
  "purchasePrice",
  "warrantyEndDate",
  "note",
] as const;

const CUSTODY_KEYS = ["departmentId", "locationId", "holderPersonnelId"] as const;

function onAsset(
  formData: FormData,
  permission: PermissionCode,
  messages: { success: string; failure: string },
  run: (assetId: string, request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  const assetId = formString(formData, "assetId");

  return performAction(
    {
      ...messages,
      paths: () => [`/assets/registry/${assetId}`, "/assets/registry", "/assets/reports"],
    },
    async () => {
      const request = await workRequest(permission);
      await run(requireId(formData, "assetId"), request);
    },
  );
}

export async function registerAssetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return createAndOpen(
    "ไม่สามารถขึ้นทะเบียนทรัพย์สินได้",
    { list: "/assets/registry", detail: (id) => `/assets/registry/${id}` },
    async () => {
      const { actor, context } = await workRequest("assets.registry.manage");
      const input = parseInput(
        assetRegisterSchema,
        formFields(formData, [...DETAIL_KEYS, ...CUSTODY_KEYS]),
      );
      return registerAsset(input, actor, context);
    },
  );
}

export async function updateAssetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onAsset(
    formData,
    "assets.registry.manage",
    { success: "บันทึกข้อมูลทรัพย์สินแล้ว", failure: "ไม่สามารถแก้ไขได้" },
    (id, { actor, context }) =>
      updateAsset(
        id,
        parseInput(assetUpdateSchema, formFields(formData, DETAIL_KEYS)),
        actor,
        context,
      ),
  );
}

export async function transferAssetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onAsset(
    formData,
    "assets.registry.transfer",
    { success: "บันทึกการโอนแล้ว", failure: "ไม่สามารถโอนทรัพย์สินได้" },
    (id, { actor, context }) =>
      transferAsset(
        id,
        parseInput(assetTransferSchema, formFields(formData, [...CUSTODY_KEYS, "reason"])),
        actor,
        context,
      ),
  );
}

export async function setAssetStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onAsset(
    formData,
    "assets.registry.manage",
    { success: "เปลี่ยนสถานะแล้ว", failure: "ไม่สามารถเปลี่ยนสถานะได้" },
    (id, { actor, context }) => {
      const input = parseInput(assetStatusSchema, formFields(formData, ["status", "reason"]));
      return setAssetStatus(id, input.status, input.reason, actor, context);
    },
  );
}

export async function openAssetMaintenanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onAsset(
    formData,
    "assets.maintenance.manage",
    { success: "เปิดรายการซ่อมบำรุงแล้ว", failure: "ไม่สามารถเปิดรายการได้" },
    (id, { actor, context }) =>
      openAssetMaintenance(
        id,
        parseInput(assetMaintenanceSchema, {
          ...formFields(formData, [
            "type",
            "title",
            "description",
            "vendor",
            "startedOn",
            "ticketId",
          ]),
          outOfService: formBoolean(formData, "outOfService"),
        }),
        actor,
        context,
      ),
  );
}

export async function completeAssetMaintenanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onAsset(
    formData,
    "assets.maintenance.manage",
    { success: "ปิดรายการซ่อมบำรุงแล้ว", failure: "ไม่สามารถปิดรายการได้" },
    (_id, { actor, context }) =>
      completeAssetMaintenance(
        requireId(formData, "maintenanceId"),
        parseInput(
          assetCompletionSchema,
          formFields(formData, ["completedOn", "result", "cost", "resultingStatus"]),
        ),
        actor,
        context,
      ),
  );
}

export async function cancelAssetMaintenanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onAsset(
    formData,
    "assets.maintenance.manage",
    { success: "ยกเลิกรายการแล้ว", failure: "ไม่สามารถยกเลิกรายการได้" },
    (_id, { actor, context }) =>
      cancelAssetMaintenance(
        requireId(formData, "maintenanceId"),
        formString(formData, "reason"),
        actor,
        context,
      ),
  );
}

const optionalRecordId = (formData: FormData) =>
  formString(formData, "id") ? requireId(formData, "id") : null;

export async function saveAssetCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "บันทึกหมวดหมู่แล้ว",
      failure: "ไม่สามารถบันทึกหมวดหมู่ได้",
      paths: () => ["/assets/settings"],
    },
    async () => {
      const { actor, context } = await workRequest("assets.reference.manage");
      const input = parseInput(assetCategorySchema, {
        ...formFields(formData, ["code", "name", "description"]),
        isActive: formBoolean(formData, "isActive"),
      });
      await saveAssetCategory(optionalRecordId(formData), input, actor, context);
    },
  );
}

export async function saveAssetLocationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "บันทึกสถานที่แล้ว",
      failure: "ไม่สามารถบันทึกสถานที่ได้",
      paths: () => ["/assets/settings"],
    },
    async () => {
      const { actor, context } = await workRequest("assets.reference.manage");
      const input = parseInput(assetLocationSchema, {
        ...formFields(formData, ["code", "name", "building", "floor", "room"]),
        isActive: formBoolean(formData, "isActive"),
      });
      await saveAssetLocation(optionalRecordId(formData), input, actor, context);
    },
  );
}
