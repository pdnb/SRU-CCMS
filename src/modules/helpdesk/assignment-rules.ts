import type { Prisma } from "@/generated/prisma/client";
import { scopeFor, type UnitShape, type WorkContext } from "@/modules/work-management/access";

const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

/**
 * People who can work a ticket: active, with an active account holding
 * `helpdesk.tickets.work`. With a context and unit it also applies the
 * assigner's scope, so the picker and the service can never disagree.
 */
export function assignableWhere(
  context?: WorkContext,
  unit?: UnitShape,
): Prisma.PersonnelWhereInput {
  const able: Prisma.PersonnelWhereInput = {
    status: "ACTIVE",
    user: {
      status: "ACTIVE",
      roles: {
        some: {
          role: { permissions: { some: { permission: { code: "helpdesk.tickets.work" } } } },
        },
      },
    },
  };
  if (!context || !unit) return able;

  const scope = scopeFor(context, "helpdesk.tickets.manage");
  if (scope === "ALL") return able;

  const inTeam: Prisma.PersonnelWhereInput = {
    teamMemberships: { some: { teamId: unit.teamId ?? NO_MATCH_ID, endDate: null } },
  };
  const inDepartment: Prisma.PersonnelWhereInput = {
    assignments: { some: { departmentId: { in: [...context.departmentIds] }, endDate: null } },
  };

  if (scope === "DEPARTMENT") return { AND: [able, { OR: [inTeam, inDepartment] }] };
  if (scope === "TEAM") return { AND: [able, inTeam] };
  return { id: NO_MATCH_ID };
}
