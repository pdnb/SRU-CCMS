import type { Prisma } from "@/generated/prisma/client";
import {
  canActOnDepartment,
  canReachOwned,
  NO_MATCH_ID,
  reachableDepartmentFilter,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";

export interface SystemAccessShape {
  departmentId: string;
  ownerPersonnelId: string | null;
}

export const canViewSystem = (context: WorkContext, system: SystemAccessShape): boolean =>
  canReachOwned(
    context,
    "infrastructure.systems.read",
    system.departmentId,
    system.ownerPersonnelId,
  );

export const canReportOn = (context: WorkContext, system: SystemAccessShape): boolean =>
  canReachOwned(
    context,
    "infrastructure.incidents.report",
    system.departmentId,
    system.ownerPersonnelId,
  );

export const managesIncidents = (context: WorkContext, system: SystemAccessShape): boolean =>
  canActOnDepartment(context, "infrastructure.incidents.manage", system.departmentId);

export function visibleSystemWhere(context: WorkContext): Prisma.InfrastructureSystemWhereInput {
  const filter = reachableDepartmentFilter(context, "infrastructure.systems.read");
  if (filter === null) return {};
  if (filter === "none") return { id: NO_MATCH_ID };

  return {
    OR: [{ departmentId: { in: filter.departmentIds } }, { ownerPersonnelId: filter.personnelId }],
  };
}

/** Subnets have no individual owner: a covering department scope is required. */
export function visibleSubnetWhere(context: WorkContext): Prisma.IpSubnetWhereInput {
  const filter = reachableDepartmentFilter(context, "infrastructure.systems.read");
  if (filter === null) return {};
  if (filter === "none") return { id: NO_MATCH_ID };

  return { departmentId: { in: filter.departmentIds } };
}
