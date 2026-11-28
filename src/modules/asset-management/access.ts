/** Asset visibility (ADR-0007 §1). Pure. */
import type { Prisma } from "@/generated/prisma/client";
import { can, scopeFor, type WorkContext } from "@/modules/work-management/access";

const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

export interface AssetAccessShape {
  departmentId: string;
  holderPersonnelId: string | null;
}

/** The holder always sees their own asset; others need a covering read scope. */
export function canViewAsset(context: WorkContext, asset: AssetAccessShape): boolean {
  if (context.personnelId !== null && asset.holderPersonnelId === context.personnelId) return true;

  const scope = scopeFor(context, "assets.registry.read");
  if (scope === "ALL") return true;
  return scope === "DEPARTMENT" && context.departmentIds.includes(asset.departmentId);
}

export function visibleAssetWhere(context: WorkContext): Prisma.AssetWhereInput {
  if (!can(context, "assets.registry.read")) return { id: NO_MATCH_ID };

  const scope = scopeFor(context, "assets.registry.read");
  if (scope === "ALL") return {};

  const any: Prisma.AssetWhereInput[] = [{ holderPersonnelId: context.personnelId ?? NO_MATCH_ID }];
  if (scope === "DEPARTMENT") any.push({ departmentId: { in: [...context.departmentIds] } });

  return { OR: any };
}
