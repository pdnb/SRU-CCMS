import "server-only";
import type { Asset } from "@/generated/prisma/client";
import type { ActorContext } from "@/modules/identity/user-service";
import { auditAsset, changeAssetStatus } from "@/modules/asset-management/asset-transaction";
import { statusAfterCustodyChange } from "@/modules/asset-management/rules";
import type { Tx } from "@/modules/service-shared/records";

export interface Custody {
  departmentId: string;
  locationId: string | null;
  holderPersonnelId: string | null;
}

export const sameCustody = (a: Custody, b: Custody): boolean =>
  a.departmentId === b.departmentId &&
  a.locationId === b.locationId &&
  a.holderPersonnelId === b.holderPersonnelId;

/**
 * The single writer of department, location and holder, so every movement has a
 * transfer record. Callers authorize and lock the asset first.
 */
export async function recordCustodyChange(
  tx: Tx,
  asset: Asset,
  next: Custody,
  reason: string,
  actor: ActorContext,
  now: Date,
): Promise<void> {
  await tx.asset.update({ where: { id: asset.id }, data: next });
  await tx.assetTransfer.create({
    data: {
      assetId: asset.id,
      fromDepartmentId: asset.departmentId,
      toDepartmentId: next.departmentId,
      fromLocationId: asset.locationId,
      toLocationId: next.locationId,
      fromHolderId: asset.holderPersonnelId,
      toHolderId: next.holderPersonnelId,
      reason,
      transferredById: actor.actorUserId,
      createdAt: now,
    },
  });
  await auditAsset(tx, actor, "asset.transferred", asset.id, {
    from: {
      departmentId: asset.departmentId,
      locationId: asset.locationId,
      holderPersonnelId: asset.holderPersonnelId,
    },
    to: { ...next },
    reason,
  });

  const status = statusAfterCustodyChange(
    asset.status,
    asset.holderPersonnelId,
    next.holderPersonnelId,
  );
  await changeAssetStatus(tx, asset, status, reason, actor, now);
  Object.assign(asset, next);
}
