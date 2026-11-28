import "server-only";
import type { AssetStatus } from "@/generated/prisma/enums";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  auditAsset,
  changeAssetStatus,
  withLockedAsset,
} from "@/modules/asset-management/asset-transaction";
import { recordCustodyChange, sameCustody } from "@/modules/asset-management/custody";
import { canSetAssetStatus, UNAVAILABLE_ASSET_STATUSES } from "@/modules/asset-management/rules";
import {
  changedFields,
  nextDocumentNumber,
  orDuplicate,
  requireActiveDepartment,
  requireActivePersonnel,
  requireDepartmentAuthority,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, invalid, requireCan, requireText } from "@/modules/work-management/errors";

export interface AssetDetailsInput {
  name: string;
  categoryId: string;
  propertyNumber?: string;
  manufacturer?: string;
  model?: string;
  serialNumber?: string;
  specification?: string;
  purchaseDate?: Date;
  /** Decimal string; never a float. */
  purchasePrice?: string;
  warrantyEndDate?: Date;
  note?: string;
}

export interface CustodyInput {
  departmentId: string;
  locationId?: string;
  holderPersonnelId?: string;
}

export type RegisterAssetInput = AssetDetailsInput & CustodyInput;

const duplicate = <T>(run: () => Promise<T>) =>
  orDuplicate("DUPLICATE_ASSET", "หมายเลขครุภัณฑ์ หรือ serial number ของผู้ผลิตนี้ มีในทะเบียนแล้ว", run);

function detailColumns(input: AssetDetailsInput) {
  return {
    name: input.name,
    categoryId: input.categoryId,
    propertyNumber: input.propertyNumber ?? null,
    manufacturer: input.manufacturer ?? null,
    model: input.model ?? null,
    serialNumber: input.serialNumber ?? null,
    specification: input.specification ?? null,
    purchaseDate: input.purchaseDate ?? null,
    purchasePrice: input.purchasePrice ?? null,
    warrantyEndDate: input.warrantyEndDate ?? null,
    note: input.note ?? null,
  };
}

async function requireCategory(tx: Tx, categoryId: string): Promise<void> {
  const category = await tx.assetCategory.findUnique({ where: { id: categoryId } });
  if (!category?.isActive) throw invalid("CATEGORY_UNAVAILABLE", "หมวดหมู่ที่เลือกใช้งานไม่ได้");
}

export async function requireLocation(tx: Tx, locationId: string): Promise<void> {
  const location = await tx.assetLocation.findUnique({ where: { id: locationId } });
  if (!location?.isActive) throw invalid("LOCATION_UNAVAILABLE", "สถานที่ที่เลือกใช้งานไม่ได้");
}

export async function registerAsset(
  input: RegisterAssetInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireDepartmentAuthority(context, "assets.registry.manage", input.departmentId);

  return duplicate(() =>
    transaction(async (tx) => {
      await requireCategory(tx, input.categoryId);
      await requireActiveDepartment(tx, input.departmentId);
      if (input.locationId) await requireLocation(tx, input.locationId);
      if (input.holderPersonnelId) await requireActivePersonnel(tx, input.holderPersonnelId);

      const custody = {
        departmentId: input.departmentId,
        locationId: input.locationId ?? null,
        holderPersonnelId: input.holderPersonnelId ?? null,
      };
      const status: AssetStatus = custody.holderPersonnelId ? "IN_USE" : "IN_STOCK";
      const asset = await tx.asset.create({
        data: {
          ...detailColumns(input),
          ...custody,
          assetCode: await nextDocumentNumber(tx, "AST", now),
          status,
          createdById: actor.actorUserId,
          createdAt: now,
          transfers: {
            create: {
              toDepartmentId: custody.departmentId,
              toLocationId: custody.locationId,
              toHolderId: custody.holderPersonnelId,
              reason: "ขึ้นทะเบียน",
              transferredById: actor.actorUserId,
              createdAt: now,
            },
          },
          statusHistory: {
            create: {
              toStatus: status,
              reason: "ขึ้นทะเบียน",
              actorId: actor.actorUserId,
              createdAt: now,
            },
          },
        },
      });
      await auditAsset(tx, actor, "asset.registered", asset.id, {
        assetCode: asset.assetCode,
        name: asset.name,
        ...custody,
      });

      return asset.id;
    }),
  );
}

export async function updateAsset(
  assetId: string,
  input: AssetDetailsInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "assets.registry.manage");

  await duplicate(() =>
    withLockedAsset(assetId, context, async (tx, asset) => {
      requireDepartmentAuthority(context, "assets.registry.manage", asset.departmentId);
      if (asset.status === "RETIRED") {
        throw conflict("ASSET_UNAVAILABLE", "ทรัพย์สินที่จำหน่ายแล้วแก้ไขไม่ได้");
      }
      if (input.categoryId !== asset.categoryId) await requireCategory(tx, input.categoryId);

      const next = detailColumns(input);
      const changes = changedFields(
        { ...asset, purchasePrice: asset.purchasePrice?.toFixed(2) ?? null },
        {
          ...next,
          purchasePrice: input.purchasePrice ? Number(input.purchasePrice).toFixed(2) : null,
        },
      );
      if (Object.keys(changes).length === 0) return;

      await tx.asset.update({ where: { id: assetId }, data: next });
      await auditAsset(tx, actor, "asset.updated", assetId, changes);
    }),
  );
}

export async function transferAsset(
  assetId: string,
  input: CustodyInput & { reason: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, "assets.registry.transfer");

  await withLockedAsset(assetId, context, async (tx, asset) => {
    requireDepartmentAuthority(context, "assets.registry.transfer", asset.departmentId);
    requireDepartmentAuthority(context, "assets.registry.transfer", input.departmentId);
    if (UNAVAILABLE_ASSET_STATUSES.includes(asset.status)) {
      throw conflict("ASSET_UNAVAILABLE", "ทรัพย์สินที่สูญหายหรือจำหน่ายแล้วโอนไม่ได้");
    }

    const next = {
      departmentId: input.departmentId,
      locationId: input.locationId ?? null,
      holderPersonnelId: input.holderPersonnelId ?? null,
    };
    if (sameCustody(asset, next)) {
      throw invalid("NOTHING_TO_TRANSFER", "ยังไม่ได้เปลี่ยนหน่วยงาน สถานที่ หรือผู้ถือครอง");
    }
    const reason = requireText(input.reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการโอน").slice(0, 500);

    const moving = next.departmentId !== asset.departmentId || next.locationId !== asset.locationId;
    if (moving && (await tx.labDevice.count({ where: { assetId, removedAt: null } })) > 0) {
      throw conflict("ASSET_IN_LAB", "เครื่องนี้ติดตั้งในห้องปฏิบัติการ กรุณาถอดออกจากห้องก่อนย้าย");
    }
    if (next.departmentId !== asset.departmentId) {
      await requireActiveDepartment(tx, next.departmentId);
    }
    if (next.locationId && next.locationId !== asset.locationId) {
      await requireLocation(tx, next.locationId);
    }
    if (next.holderPersonnelId && next.holderPersonnelId !== asset.holderPersonnelId) {
      await requireActivePersonnel(tx, next.holderPersonnelId);
    }

    await recordCustodyChange(tx, asset, next, reason, actor, now);
  });
}

export async function setAssetStatus(
  assetId: string,
  status: AssetStatus,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  requireCan(context, "assets.registry.manage");

  await withLockedAsset(assetId, context, async (tx, asset) => {
    requireDepartmentAuthority(context, "assets.registry.manage", asset.departmentId);
    if (!canSetAssetStatus(asset.status, status)) {
      throw conflict("INVALID_ASSET_STATUS", "เปลี่ยนเป็นสถานะที่เลือกโดยตรงไม่ได้");
    }
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผล").slice(0, 500);

    if (status === "RETIRED") {
      if (asset.holderPersonnelId) {
        throw conflict("ASSET_STILL_HELD", "กรุณาโอนคืนจากผู้ถือครองก่อนจำหน่าย");
      }
      const [openWork, installed] = await Promise.all([
        tx.assetMaintenance.count({ where: { assetId, status: "OPEN" } }),
        tx.labDevice.count({ where: { assetId, removedAt: null } }),
      ]);
      if (openWork > 0) {
        throw conflict("ASSET_HAS_OPEN_WORK", "ยังมีรายการซ่อมบำรุงที่ไม่ปิด");
      }
      if (installed > 0) {
        throw conflict("ASSET_IN_LAB", "กรุณาถอดออกจากห้องปฏิบัติการก่อนจำหน่าย");
      }
    }

    await changeAssetStatus(tx, asset, status, note, actor, now);
  });
}
