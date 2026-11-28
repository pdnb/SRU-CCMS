"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formString } from "@/modules/identity/actions/action-helpers";
import type { PermissionCode } from "@/modules/identity/permissions";
import {
  cancelUsage,
  installDevice,
  recordInspection,
  recordUsage,
  removeDevice,
  saveLaboratory,
} from "@/modules/laboratory/lab-service";
import {
  inspectionSchema,
  installDeviceSchema,
  laboratorySchema,
  usageSchema,
} from "@/modules/laboratory/schemas";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";

const labPaths = (labId: string) => [`/laboratories/rooms/${labId}`, "/laboratories/rooms"];

function onLab(
  formData: FormData,
  permission: PermissionCode,
  messages: { success: string; failure: string },
  run: (labId: string, request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  const labId = formString(formData, "labId");

  return performAction({ ...messages, paths: () => labPaths(labId) }, async () => {
    const request = await workRequest(permission);
    await run(requireId(formData, "labId"), request);
  });
}

export async function saveLaboratoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const save = async () => {
    const { actor, context } = await workRequest("labs.rooms.manage");
    const input = parseInput(
      laboratorySchema,
      formFields(formData, [
        "code",
        "name",
        "departmentId",
        "locationId",
        "caretakerPersonnelId",
        "capacity",
        "description",
        "status",
      ]),
    );
    const id = formString(formData, "labId") ? requireId(formData, "labId") : null;
    return saveLaboratory(id, input, actor, context);
  };

  const existing = formString(formData, "labId");
  if (existing) {
    return performAction(
      {
        success: "บันทึกข้อมูลห้องแล้ว",
        failure: "ไม่สามารถบันทึกห้องได้",
        paths: () => labPaths(existing),
      },
      save,
    );
  }

  return createAndOpen(
    "ไม่สามารถสร้างห้องปฏิบัติการได้",
    { list: "/laboratories/rooms", detail: (id) => `/laboratories/rooms/${id}` },
    save,
  );
}

export async function installDeviceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onLab(
    formData,
    "labs.rooms.manage",
    { success: "ติดตั้งเครื่องแล้ว", failure: "ไม่สามารถติดตั้งเครื่องได้" },
    (id, { actor, context }) =>
      installDevice(
        id,
        parseInput(installDeviceSchema, formFields(formData, ["assetId", "position"])),
        actor,
        context,
      ),
  );
}

export async function removeDeviceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onLab(
    formData,
    "labs.rooms.manage",
    { success: "ถอดเครื่องแล้ว", failure: "ไม่สามารถถอดเครื่องได้" },
    (_id, { actor, context }) =>
      removeDevice(requireId(formData, "deviceId"), formString(formData, "reason"), actor, context),
  );
}

export async function recordInspectionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onLab(
    formData,
    "labs.rooms.inspect",
    { success: "บันทึกผลตรวจห้องแล้ว", failure: "ไม่สามารถบันทึกผลตรวจได้" },
    (id, { actor, context }) =>
      recordInspection(
        id,
        parseInput(
          inspectionSchema,
          formFields(formData, [
            "inspectedOn",
            "result",
            "computersTotal",
            "computersWorking",
            "notes",
          ]),
        ),
        actor,
        context,
      ),
  );
}

export async function recordUsageAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onLab(
    formData,
    "labs.rooms.inspect",
    { success: "บันทึกการใช้ห้องแล้ว", failure: "ไม่สามารถบันทึกการใช้ห้องได้" },
    (id, { actor, context }) =>
      recordUsage(
        id,
        parseInput(
          usageSchema,
          formFields(formData, ["startsAt", "endsAt", "purpose", "userGroup", "attendeeCount"]),
        ),
        actor,
        context,
      ),
  );
}

export async function cancelUsageAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onLab(
    formData,
    "labs.rooms.inspect",
    { success: "ยกเลิกบันทึกการใช้ห้องแล้ว", failure: "ไม่สามารถยกเลิกบันทึกได้" },
    (_id, { actor, context }) => cancelUsage(requireId(formData, "usageId"), actor, context),
  );
}
