/** Asset status rules (ADR-0007 §4). Pure. */
import type { AssetStatus } from "@/generated/prisma/enums";

/**
 * Whether a person may set the status directly. Maintenance records alone move
 * an asset into and out of UNDER_MAINTENANCE.
 */
export function canSetAssetStatus(from: AssetStatus, to: AssetStatus): boolean {
  if (from === to || from === "RETIRED" || from === "UNDER_MAINTENANCE") return false;
  return to !== "UNDER_MAINTENANCE";
}

/** Handing an asset to a person puts it into use; taking it back stocks it. */
export function statusAfterCustodyChange(
  status: AssetStatus,
  fromHolderId: string | null,
  toHolderId: string | null,
): AssetStatus {
  if (status === "IN_STOCK" && !fromHolderId && toHolderId) return "IN_USE";
  if (status === "IN_USE" && fromHolderId && !toHolderId) return "IN_STOCK";
  return status;
}

export const UNAVAILABLE_ASSET_STATUSES: readonly AssetStatus[] = ["LOST", "RETIRED"];
