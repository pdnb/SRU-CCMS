import type { Prisma } from "@/generated/prisma/client";
import {
  canReachOwned,
  NO_MATCH_ID,
  reachableDepartmentFilter,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";

export interface LabAccessShape {
  departmentId: string;
  caretakerPersonnelId: string | null;
}

export const canViewLab = (context: WorkContext, lab: LabAccessShape): boolean =>
  canReachOwned(context, "labs.rooms.read", lab.departmentId, lab.caretakerPersonnelId);

/** Inspections and usage: managers of the unit, or the room's caretaker. */
export const canInspectLab = (context: WorkContext, lab: LabAccessShape): boolean =>
  canReachOwned(context, "labs.rooms.inspect", lab.departmentId, lab.caretakerPersonnelId);

export function visibleLabWhere(context: WorkContext): Prisma.LaboratoryWhereInput {
  const filter = reachableDepartmentFilter(context, "labs.rooms.read");
  if (filter === null) return {};
  if (filter === "none") return { id: NO_MATCH_ID };

  return {
    OR: [
      { departmentId: { in: filter.departmentIds } },
      { caretakerPersonnelId: filter.personnelId },
    ],
  };
}
