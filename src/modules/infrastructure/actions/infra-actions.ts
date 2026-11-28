"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString } from "@/modules/identity/actions/action-helpers";
import type { PermissionCode } from "@/modules/identity/permissions";
import {
  addIncidentNote,
  cancelIncident,
  closeIncident,
  investigateIncident,
  reopenIncident,
  reportIncident,
  resolveIncident,
  updateIncident,
} from "@/modules/infrastructure/incident-service";
import { allocateIp, releaseIp, saveSubnet } from "@/modules/infrastructure/ip-service";
import {
  cancelSystemMaintenance,
  completeSystemMaintenance,
  openSystemMaintenance,
} from "@/modules/infrastructure/maintenance-service";
import {
  allocationSchema,
  incidentReportSchema,
  incidentResolveSchema,
  incidentUpdateSchema,
  subnetSchema,
  systemSchema,
} from "@/modules/infrastructure/schemas";
import { saveSystem } from "@/modules/infrastructure/system-service";
import { completionSchema, maintenanceFields } from "@/modules/asset-management/schemas";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import { optionalId } from "@/modules/service-shared/schemas";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";
import { z } from "zod";

type Permissions = [PermissionCode, ...PermissionCode[]];

const PROGRESS: Permissions = [
  "infrastructure.incidents.report",
  "infrastructure.incidents.manage",
];
const MANAGE: Permissions = ["infrastructure.systems.manage"];
const INCIDENT_MANAGE: Permissions = ["infrastructure.incidents.manage"];

const systemMaintenanceSchema = z.object({ ...maintenanceFields, incidentId: optionalId });

/** An update of one record that stays on its page. */
function onRecord(
  formData: FormData,
  idKey: "systemId" | "subnetId" | "incidentId",
  permissions: Permissions,
  messages: { success: string; failure: string },
  run: (id: string, request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  const id = formString(formData, idKey);
  const base = {
    systemId: "/infrastructure/systems",
    subnetId: "/infrastructure/subnets",
    incidentId: "/infrastructure/incidents",
  }[idKey];

  return performAction({ ...messages, paths: () => [`${base}/${id}`, base] }, async () => {
    const request = await workRequest(...permissions);
    await run(requireId(formData, idKey), request);
  });
}

export async function saveSystemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const existing = formString(formData, "systemId");
  const save = async () => {
    const { actor, context } = await workRequest(...MANAGE);
    const input = parseInput(
      systemSchema,
      formFields(formData, [
        "code",
        "name",
        "type",
        "status",
        "criticality",
        "departmentId",
        "locationId",
        "assetId",
        "ownerPersonnelId",
        "hostSystemId",
        "hostname",
        "operatingSystem",
        "manufacturer",
        "model",
        "serviceUrl",
        "ssid",
        "description",
      ]),
    );
    return saveSystem(existing ? requireId(formData, "systemId") : null, input, actor, context);
  };

  if (existing) {
    return performAction(
      {
        success: "บันทึกข้อมูลระบบแล้ว",
        failure: "ไม่สามารถบันทึกระบบได้",
        paths: () => [`/infrastructure/systems/${existing}`, "/infrastructure/systems"],
      },
      save,
    );
  }
  return createAndOpen(
    "ไม่สามารถขึ้นทะเบียนระบบได้",
    { list: "/infrastructure/systems", detail: (id) => `/infrastructure/systems/${id}` },
    save,
  );
}

export async function saveSubnetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const existing = formString(formData, "subnetId");
  const save = async () => {
    const { actor, context } = await workRequest(...MANAGE);
    const input = parseInput(subnetSchema, {
      ...formFields(formData, [
        "code",
        "name",
        "cidr",
        "gateway",
        "vlanId",
        "departmentId",
        "description",
      ]),
      isActive: formBoolean(formData, "isActive"),
    });
    return saveSubnet(existing ? requireId(formData, "subnetId") : null, input, actor, context);
  };

  if (existing) {
    return performAction(
      {
        success: "บันทึกเครือข่ายแล้ว",
        failure: "ไม่สามารถบันทึกเครือข่ายได้",
        paths: () => [`/infrastructure/subnets/${existing}`, "/infrastructure/subnets"],
      },
      save,
    );
  }
  return createAndOpen(
    "ไม่สามารถสร้างเครือข่ายได้",
    { list: "/infrastructure/subnets", detail: (id) => `/infrastructure/subnets/${id}` },
    save,
  );
}

export async function allocateIpAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "subnetId",
    MANAGE,
    { success: "บันทึกการใช้ IP แล้ว", failure: "ไม่สามารถบันทึก IP ได้" },
    (id, { actor, context }) =>
      allocateIp(
        id,
        parseInput(
          allocationSchema,
          formFields(formData, ["address", "status", "systemId", "hostname", "description"]),
        ),
        actor,
        context,
      ),
  );
}

export async function releaseIpAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "subnetId",
    MANAGE,
    { success: "คืนหมายเลข IP แล้ว", failure: "ไม่สามารถคืน IP ได้" },
    (_id, { actor, context }) => releaseIp(requireId(formData, "ipId"), actor, context),
  );
}

export async function reportIncidentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return createAndOpen(
    "ไม่สามารถบันทึกเหตุขัดข้องได้",
    { list: "/infrastructure/incidents", detail: (id) => `/infrastructure/incidents/${id}` },
    async () => {
      const { actor, context } = await workRequest("infrastructure.incidents.report");
      const input = parseInput(
        incidentReportSchema,
        formFields(formData, [
          "systemId",
          "title",
          "description",
          "severity",
          "occurredAt",
          "impact",
          "ownerPersonnelId",
          "ticketId",
        ]),
      );
      return reportIncident(input, actor, context);
    },
  );
}

export async function addIncidentNoteAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "incidentId",
    PROGRESS,
    { success: "บันทึกความคืบหน้าแล้ว", failure: "ไม่สามารถบันทึกได้" },
    (id, { actor, context }) => addIncidentNote(id, formString(formData, "note"), actor, context),
  );
}

export async function investigateIncidentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "incidentId",
    PROGRESS,
    { success: "เริ่มตรวจสอบแล้ว", failure: "ไม่สามารถเริ่มตรวจสอบได้" },
    (id, { actor, context }) =>
      investigateIncident(id, formString(formData, "note"), actor, context),
  );
}

export async function reopenIncidentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "incidentId",
    PROGRESS,
    { success: "เปิดเหตุขัดข้องอีกครั้งแล้ว", failure: "ไม่สามารถเปิดอีกครั้งได้" },
    (id, { actor, context }) => reopenIncident(id, formString(formData, "note"), actor, context),
  );
}

export async function resolveIncidentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "incidentId",
    PROGRESS,
    { success: "บันทึกการแก้ไขแล้ว", failure: "ไม่สามารถบันทึกการแก้ไขได้" },
    (id, { actor, context }) =>
      resolveIncident(
        id,
        parseInput(
          incidentResolveSchema,
          formFields(formData, ["resolution", "resolvedAt", "rootCause"]),
        ),
        actor,
        context,
      ),
  );
}

export async function closeIncidentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "incidentId",
    INCIDENT_MANAGE,
    { success: "ปิดเหตุขัดข้องแล้ว", failure: "ไม่สามารถปิดเหตุได้" },
    (id, { actor, context }) =>
      closeIncident(id, formString(formData, "rootCause"), actor, context),
  );
}

export async function cancelIncidentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "incidentId",
    INCIDENT_MANAGE,
    { success: "ยกเลิกเหตุขัดข้องแล้ว", failure: "ไม่สามารถยกเลิกได้" },
    (id, { actor, context }) => cancelIncident(id, formString(formData, "reason"), actor, context),
  );
}

export async function updateIncidentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "incidentId",
    INCIDENT_MANAGE,
    { success: "บันทึกการประเมินแล้ว", failure: "ไม่สามารถบันทึกได้" },
    (id, { actor, context }) =>
      updateIncident(
        id,
        parseInput(
          incidentUpdateSchema,
          formFields(formData, ["severity", "impact", "ownerPersonnelId"]),
        ),
        actor,
        context,
      ),
  );
}

export async function openSystemMaintenanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "systemId",
    MANAGE,
    { success: "เปิดรายการบำรุงรักษาแล้ว", failure: "ไม่สามารถเปิดรายการได้" },
    (id, { actor, context }) =>
      openSystemMaintenance(
        id,
        parseInput(
          systemMaintenanceSchema,
          formFields(formData, [
            "type",
            "title",
            "description",
            "vendor",
            "startedOn",
            "incidentId",
          ]),
        ),
        actor,
        context,
      ),
  );
}

export async function completeSystemMaintenanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "systemId",
    MANAGE,
    { success: "ปิดรายการบำรุงรักษาแล้ว", failure: "ไม่สามารถปิดรายการได้" },
    (_id, { actor, context }) =>
      completeSystemMaintenance(
        requireId(formData, "maintenanceId"),
        parseInput(completionSchema, formFields(formData, ["completedOn", "result", "cost"])),
        actor,
        context,
      ),
  );
}

export async function cancelSystemMaintenanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    "systemId",
    MANAGE,
    { success: "ยกเลิกรายการแล้ว", failure: "ไม่สามารถยกเลิกรายการได้" },
    (_id, { actor, context }) =>
      cancelSystemMaintenance(
        requireId(formData, "maintenanceId"),
        formString(formData, "reason"),
        actor,
        context,
      ),
  );
}
