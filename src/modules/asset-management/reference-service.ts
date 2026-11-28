import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  auditRecord,
  changedFields,
  orDuplicate,
  requireOrganizationWide,
  transaction,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { missing } from "@/modules/work-management/errors";

export interface AssetCategoryInput {
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export interface AssetLocationInput {
  code: string;
  name: string;
  building?: string;
  floor?: string;
  room?: string;
  isActive: boolean;
}

const duplicateCode = <T>(run: () => Promise<T>) =>
  orDuplicate("DUPLICATE_CODE", "รหัสนี้ถูกใช้แล้ว", run);

export async function saveAssetCategory(
  id: string | null,
  input: AssetCategoryInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireOrganizationWide(context, "assets.reference.manage");
  const data = { ...input, description: input.description ?? null };

  return duplicateCode(() =>
    transaction(async (tx) => {
      const previous = id ? await tx.assetCategory.findUnique({ where: { id } }) : null;
      if (id && !previous) throw missing("CATEGORY_NOT_FOUND", "ไม่พบหมวดหมู่");

      const saved = id
        ? await tx.assetCategory.update({ where: { id }, data })
        : await tx.assetCategory.create({ data });
      await auditRecord(
        tx,
        actor,
        id ? "asset.category.updated" : "asset.category.created",
        "asset_category",
        saved.id,
        previous ? changedFields(previous, data) : data,
      );
      return saved.id;
    }),
  );
}

export async function saveAssetLocation(
  id: string | null,
  input: AssetLocationInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireOrganizationWide(context, "assets.reference.manage");
  const data = {
    ...input,
    building: input.building ?? null,
    floor: input.floor ?? null,
    room: input.room ?? null,
  };

  return duplicateCode(() =>
    transaction(async (tx) => {
      const previous = id ? await tx.assetLocation.findUnique({ where: { id } }) : null;
      if (id && !previous) throw missing("LOCATION_NOT_FOUND", "ไม่พบสถานที่");

      const saved = id
        ? await tx.assetLocation.update({ where: { id }, data })
        : await tx.assetLocation.create({ data });
      await auditRecord(
        tx,
        actor,
        id ? "asset.location.updated" : "asset.location.created",
        "asset_location",
        saved.id,
        previous ? changedFields(previous, data) : data,
      );
      return saved.id;
    }),
  );
}

export const listAssetCategories = (activeOnly = false) =>
  prisma.assetCategory.findMany({
    where: activeOnly ? { isActive: true } : {},
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });

export const listAssetLocations = (activeOnly = false) =>
  prisma.assetLocation.findMany({
    where: activeOnly ? { isActive: true } : {},
    orderBy: [{ code: "asc" }],
  });
