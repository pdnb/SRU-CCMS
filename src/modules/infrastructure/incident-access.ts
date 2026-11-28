import type { Prisma } from "@/generated/prisma/client";
import {
  canViewSystem,
  visibleSystemWhere,
  type SystemAccessShape,
} from "@/modules/infrastructure/access";
import { NO_MATCH_ID } from "@/modules/service-shared/records";
import { can, type WorkContext } from "@/modules/work-management/access";

/** Visible with the system, or to the person made responsible for the incident. */
export function canViewIncident(
  context: WorkContext,
  incident: { ownerPersonnelId: string | null; system: SystemAccessShape },
): boolean {
  const own =
    context.personnelId !== null &&
    incident.ownerPersonnelId === context.personnelId &&
    can(context, "infrastructure.systems.read");
  return own || canViewSystem(context, incident.system);
}

export function visibleIncidentWhere(
  context: WorkContext,
): Prisma.InfrastructureIncidentWhereInput {
  if (!can(context, "infrastructure.systems.read")) return { id: NO_MATCH_ID };

  const systems = visibleSystemWhere(context);
  // Prisma drops an empty filter inside OR, so "no restriction" is handled here.
  if (Object.keys(systems).length === 0) return {};

  return {
    OR: [{ system: systems }, { ownerPersonnelId: context.personnelId ?? NO_MATCH_ID }],
  };
}
