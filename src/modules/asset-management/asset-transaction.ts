import "server-only";
import type { Asset } from "@/generated/prisma/client";
import type { AssetStatus } from "@/generated/prisma/enums";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewAsset } from "@/modules/asset-management/access";
import { auditRecord, transaction, type Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { missing } from "@/modules/work-management/errors";

export const assetNotFound = () => missing("ASSET_NOT_FOUND", "ไม่พบทรัพย์สินที่ระบุ");

export async function lockAsset(tx: Tx, assetId: string): Promise<Asset | null> {
  await tx.$queryRaw`SELECT id FROM assets WHERE id = ${assetId}::uuid FOR UPDATE`;
  return tx.asset.findUnique({ where: { id: assetId } });
}

/** Every asset mutation runs with the row locked and visibility re-checked. */
export function withLockedAsset<T>(
  assetId: string,
  context: WorkContext,
  run: (tx: Tx, asset: Asset) => Promise<T>,
): Promise<T> {
  return transaction(async (tx) => {
    const asset = await lockAsset(tx, assetId);
    if (!asset || !canViewAsset(context, asset)) throw assetNotFound();
    return run(tx, asset);
  });
}

export const auditAsset = (
  tx: Tx,
  actor: ActorContext,
  action: string,
  assetId: string,
  changes?: Parameters<typeof auditRecord>[5],
) => auditRecord(tx, actor, action, "asset", assetId, changes);

/** The only way an existing asset changes status: recorded and audited. */
export async function changeAssetStatus(
  tx: Tx,
  asset: { id: string; status: AssetStatus },
  to: AssetStatus,
  reason: string,
  actor: ActorContext,
  now: Date,
): Promise<void> {
  const from = asset.status;
  if (from === to) return;

  await tx.asset.update({ where: { id: asset.id }, data: { status: to } });
  await tx.assetStatusHistory.create({
    data: {
      assetId: asset.id,
      fromStatus: from,
      toStatus: to,
      reason,
      actorId: actor.actorUserId,
      createdAt: now,
    },
  });
  await auditAsset(tx, actor, "asset.status_changed", asset.id, { from, to, reason });
  asset.status = to;
}
