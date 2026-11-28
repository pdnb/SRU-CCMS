import "server-only";
import type { Laboratory } from "@/generated/prisma/client";
import type { InspectionResult, LabStatus } from "@/generated/prisma/enums";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { isExclusionError } from "@/lib/db/errors";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewAsset } from "@/modules/asset-management/access";
import { requireLocation } from "@/modules/asset-management/asset-service";
import { assetNotFound, lockAsset } from "@/modules/asset-management/asset-transaction";
import { recordCustodyChange } from "@/modules/asset-management/custody";
import { UNAVAILABLE_ASSET_STATUSES } from "@/modules/asset-management/rules";
import { canInspectLab, canViewLab } from "@/modules/laboratory/access";
import {
  auditRecord,
  changedFields,
  orDuplicate,
  requireActiveDepartment,
  requireActivePersonnel,
  requireDepartmentAuthority,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  denied,
  invalid,
  missing,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";

const labNotFound = () => missing("LAB_NOT_FOUND", "ไม่พบห้องปฏิบัติการ");

export interface LaboratoryInput {
  code: string;
  name: string;
  departmentId: string;
  locationId: string;
  caretakerPersonnelId?: string;
  capacity: number;
  description?: string;
  status: LabStatus;
}

const audit = (tx: Tx, actor: ActorContext, action: string, labId: string, changes: object) =>
  auditRecord(tx, actor, action, "laboratory", labId, changes as never);

/** Locks the room and checks the viewer may see it. */
async function lockLab(tx: Tx, labId: string, context: WorkContext): Promise<Laboratory> {
  await tx.$queryRaw`SELECT id FROM laboratories WHERE id = ${labId}::uuid FOR UPDATE`;
  const lab = await tx.laboratory.findUnique({ where: { id: labId } });
  if (!lab || !canViewLab(context, lab)) throw labNotFound();
  return lab;
}

export async function saveLaboratory(
  id: string | null,
  input: LaboratoryInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireDepartmentAuthority(context, "labs.rooms.manage", input.departmentId);
  const data = {
    ...input,
    caretakerPersonnelId: input.caretakerPersonnelId ?? null,
    description: input.description ?? null,
  };

  return orDuplicate("DUPLICATE_LAB", "รหัสห้องหรือสถานที่นี้มีห้องปฏิบัติการแล้ว", () =>
    transaction(async (tx) => {
      const previous = id ? await lockLab(tx, id, context) : null;
      if (previous) {
        requireDepartmentAuthority(context, "labs.rooms.manage", previous.departmentId);
      }
      if (data.departmentId !== previous?.departmentId) {
        await requireActiveDepartment(tx, data.departmentId);
      }
      if (data.locationId !== previous?.locationId) {
        await requireLocation(tx, data.locationId);
        if (
          previous &&
          (await tx.labDevice.count({ where: { laboratoryId: id!, removedAt: null } }))
        ) {
          throw conflict("LAB_HAS_DEVICES", "กรุณาถอดเครื่องทั้งหมดก่อนย้ายสถานที่ของห้อง");
        }
      }
      if (
        data.caretakerPersonnelId &&
        data.caretakerPersonnelId !== previous?.caretakerPersonnelId
      ) {
        await requireActivePersonnel(tx, data.caretakerPersonnelId);
      }

      const saved = id
        ? await tx.laboratory.update({ where: { id }, data })
        : await tx.laboratory.create({ data });
      await audit(
        tx,
        actor,
        id ? "lab.updated" : "lab.created",
        saved.id,
        previous ? changedFields(previous, data) : data,
      );
      return saved.id;
    }),
  );
}

export async function installDevice(
  labId: string,
  input: { assetId: string; position: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, "labs.rooms.manage");

  await orDuplicate("POSITION_IN_USE", "ตำแหน่งนี้หรือเครื่องนี้ถูกใช้อยู่แล้ว", () =>
    transaction(async (tx) => {
      const lab = await lockLab(tx, labId, context);
      requireDepartmentAuthority(context, "labs.rooms.manage", lab.departmentId);
      if (lab.status === "CLOSED") {
        throw conflict("LAB_NOT_ACTIVE", "ห้องปฏิบัติการปิดใช้งานแล้ว");
      }

      const asset = await lockAsset(tx, input.assetId);
      if (!asset || !canViewAsset(context, asset)) throw assetNotFound();
      requireDepartmentAuthority(context, "labs.rooms.manage", asset.departmentId);
      if (UNAVAILABLE_ASSET_STATUSES.includes(asset.status)) {
        throw conflict("ASSET_UNAVAILABLE", "ทรัพย์สินที่สูญหายหรือจำหน่ายแล้วติดตั้งไม่ได้");
      }
      if (await tx.labDevice.count({ where: { assetId: asset.id, removedAt: null } })) {
        throw conflict("ASSET_ALREADY_INSTALLED", "เครื่องนี้ติดตั้งอยู่แล้ว กรุณาถอดออกก่อน");
      }

      const position = requireText(input.position, "POSITION_REQUIRED", "กรุณาระบุตำแหน่งติดตั้ง");
      if (asset.locationId !== lab.locationId) {
        await recordCustodyChange(
          tx,
          asset,
          {
            departmentId: asset.departmentId,
            locationId: lab.locationId,
            holderPersonnelId: asset.holderPersonnelId,
          },
          `ติดตั้งในห้อง ${lab.code} ตำแหน่ง ${position}`,
          actor,
          now,
        );
      }
      await tx.labDevice.create({
        data: {
          laboratoryId: labId,
          assetId: asset.id,
          position,
          installedById: actor.actorUserId,
          installedAt: now,
        },
      });
      await audit(tx, actor, "lab.device_installed", labId, { assetId: asset.id, position });
    }),
  );
}

export async function removeDevice(
  deviceId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, "labs.rooms.manage");
  const notFound = () => missing("DEVICE_NOT_FOUND", "ไม่พบเครื่องในห้องปฏิบัติการ");
  const found = await prisma.labDevice.findUnique({ where: { id: deviceId } });
  if (!found) throw notFound();

  await transaction(async (tx) => {
    const lab = await lockLab(tx, found.laboratoryId, context);
    requireDepartmentAuthority(context, "labs.rooms.manage", lab.departmentId);
    const device = await tx.labDevice.findUnique({ where: { id: deviceId } });
    if (!device || device.removedAt) throw notFound();
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลที่ถอดเครื่อง").slice(0, 500);

    await tx.labDevice.update({
      where: { id: deviceId },
      data: { removedAt: now, removedById: actor.actorUserId, removeReason: note },
    });
    await audit(tx, actor, "lab.device_removed", lab.id, {
      assetId: device.assetId,
      reason: note,
    });
  });

  return found.laboratoryId;
}

function requireInspector(context: WorkContext, lab: Laboratory): void {
  if (!canInspectLab(context, lab)) {
    throw denied("FORBIDDEN", "บันทึกได้เฉพาะผู้ดูแลห้องหรือผู้จัดการหน่วยงาน");
  }
}

export interface InspectionInput {
  inspectedOn: Date;
  result: InspectionResult;
  computersTotal: number;
  computersWorking: number;
  notes?: string;
}

export async function recordInspection(
  labId: string,
  input: InspectionInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, "labs.rooms.inspect");

  return transaction(async (tx) => {
    const lab = await lockLab(tx, labId, context);
    requireInspector(context, lab);

    const { computersTotal: total, computersWorking: working } = input;
    if (total < 0 || working < 0 || working > total) {
      throw invalid("INVALID_COUNT", "จำนวนเครื่องที่ใช้งานได้ต้องไม่เกินจำนวนทั้งหมด");
    }
    if (input.result !== "PASS" && !input.notes?.trim()) {
      throw invalid("NOTES_REQUIRED", "กรุณาบันทึกปัญหาที่พบ");
    }
    if (input.inspectedOn > todayInBangkok(now)) {
      throw invalid("DATE_IN_FUTURE", "วันที่ตรวจต้องไม่เกินวันนี้");
    }

    const inspection = await tx.labInspection.create({
      data: { ...input, laboratoryId: labId, inspectorId: actor.actorUserId, createdAt: now },
    });
    await audit(tx, actor, "lab.inspected", labId, {
      inspectionId: inspection.id,
      result: input.result,
    });

    return inspection.id;
  });
}

export interface UsageInput {
  startsAt: Date;
  endsAt: Date;
  purpose: string;
  userGroup?: string;
  attendeeCount: number;
}

const MAX_SESSION_HOURS = 24;

export async function recordUsage(
  labId: string,
  input: UsageInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, "labs.rooms.inspect");

  try {
    return await transaction(async (tx) => {
      const lab = await lockLab(tx, labId, context);
      requireInspector(context, lab);
      if (lab.status !== "ACTIVE") {
        throw conflict("LAB_NOT_ACTIVE", "ห้องปฏิบัติการไม่ได้เปิดใช้งาน");
      }
      const length = input.endsAt.getTime() - input.startsAt.getTime();
      if (length <= 0 || length > MAX_SESSION_HOURS * 3_600_000) {
        throw invalid("INVALID_PERIOD", "เวลาสิ้นสุดต้องหลังเวลาเริ่ม และไม่เกิน 24 ชั่วโมง");
      }

      const usage = await tx.labUsage.create({
        data: { ...input, laboratoryId: labId, recordedById: actor.actorUserId, createdAt: now },
      });
      await audit(tx, actor, "lab.usage_recorded", labId, { usageId: usage.id });

      return usage.id;
    });
  } catch (error) {
    if (isExclusionError(error)) {
      throw conflict("LAB_TIME_CONFLICT", "ช่วงเวลานี้ทับกับการใช้งานที่บันทึกไว้แล้ว");
    }
    throw error;
  }
}

export async function cancelUsage(
  usageId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, "labs.rooms.inspect");
  const notFound = () => missing("USAGE_NOT_FOUND", "ไม่พบบันทึกการใช้งาน");
  const found = await prisma.labUsage.findUnique({ where: { id: usageId } });
  if (!found) throw notFound();

  await transaction(async (tx) => {
    const lab = await lockLab(tx, found.laboratoryId, context);
    const usage = await tx.labUsage.findUnique({ where: { id: usageId } });
    if (!usage || usage.cancelledAt) throw notFound();

    const own = usage.recordedById === actor.actorUserId && canInspectLab(context, lab);
    if (!own) requireDepartmentAuthority(context, "labs.rooms.manage", lab.departmentId);

    await tx.labUsage.update({
      where: { id: usageId },
      data: { cancelledAt: now, cancelledById: actor.actorUserId },
    });
    await audit(tx, actor, "lab.usage_cancelled", lab.id, { usageId });
  });

  return found.laboratoryId;
}
