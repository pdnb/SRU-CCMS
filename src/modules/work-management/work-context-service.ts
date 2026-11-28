import "server-only";
import { prisma } from "@/lib/db/prisma";
import { collectDescendantIds } from "@/modules/organization/hierarchy";
import type { WorkContext } from "@/modules/work-management/access";

/** Loads a user's work authority from the database; never from session claims. */
export async function loadWorkContext(userId: string): Promise<WorkContext> {
  const [assignments, personnel] = await Promise.all([
    prisma.userRole.findMany({
      where: { userId },
      select: {
        scope: true,
        role: {
          select: {
            code: true,
            permissions: { select: { permission: { select: { code: true } } } },
          },
        },
      },
    }),
    prisma.personnel.findUnique({
      where: { userId },
      select: {
        id: true,
        status: true,
        assignments: { where: { endDate: null }, select: { departmentId: true } },
        teamMemberships: { where: { endDate: null }, select: { teamId: true, role: true } },
      },
    }),
  ]);

  // Only an active person carries personal authority (unit scope, assignments).
  const active = personnel?.status === "ACTIVE" ? personnel : null;
  const departmentId = active?.assignments[0]?.departmentId;
  let departmentIds: string[] = [];

  if (departmentId) {
    const departments = await prisma.department.findMany({ select: { id: true, parentId: true } });
    departmentIds = [departmentId, ...collectDescendantIds(departmentId, departments)];
  }

  const memberships = active?.teamMemberships ?? [];

  return {
    userId,
    personnelId: active?.id ?? null,
    selfPersonnelId: personnel?.id ?? null,
    grants: assignments.map((assignment) => ({
      roleCode: assignment.role.code,
      scope: assignment.scope,
      permissions: assignment.role.permissions.map((entry) => entry.permission.code),
    })),
    departmentIds,
    teamIds: memberships.map((membership) => membership.teamId),
    ledTeamIds: memberships
      .filter((membership) => membership.role === "LEADER")
      .map((membership) => membership.teamId),
  };
}
