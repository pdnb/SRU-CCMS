import "server-only";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { UserAccess } from "@/modules/identity/access";
import { collectDescendantIds } from "@/modules/organization/hierarchy";
import {
  canManageDepartment,
  canManagePersonnelRecords,
  isPersonnelInScope,
  type PersonnelScopeShape,
  type ScopeContext,
} from "@/modules/organization/scope";

export function outOfScope(message: string): AppError {
  return new AppError(message, { code: "OUT_OF_SCOPE", httpStatus: 403 });
}

/** Resolves the effective organization data scope for a user. */
export async function resolveScopeContext(access: UserAccess): Promise<ScopeContext> {
  if (access.scope === "ALL") {
    return { scope: "ALL", personnelId: null, departmentIds: [], teamIds: [], ledTeamIds: [] };
  }

  const personnel = await prisma.personnel.findUnique({
    where: { userId: access.id },
    include: {
      assignments: { where: { endDate: null }, take: 1 },
      teamMemberships: { where: { endDate: null } },
    },
  });

  if (!personnel) {
    return {
      scope: access.scope,
      personnelId: null,
      departmentIds: [],
      teamIds: [],
      ledTeamIds: [],
    };
  }

  const currentDepartmentId = personnel.assignments[0]?.departmentId ?? null;
  let departmentIds = currentDepartmentId ? [currentDepartmentId] : [];

  if (access.scope === "DEPARTMENT" && currentDepartmentId) {
    const departments = await prisma.department.findMany({ select: { id: true, parentId: true } });
    departmentIds = [
      currentDepartmentId,
      ...collectDescendantIds(currentDepartmentId, departments),
    ];
  }

  return {
    scope: access.scope,
    personnelId: personnel.id,
    departmentIds,
    teamIds: personnel.teamMemberships.map((membership) => membership.teamId),
    ledTeamIds: personnel.teamMemberships
      .filter((membership) => membership.role === "LEADER")
      .map((membership) => membership.teamId),
  };
}

export async function loadPersonnelScopeShape(
  personnelId: string,
): Promise<PersonnelScopeShape | null> {
  const personnel = await prisma.personnel.findUnique({
    where: { id: personnelId },
    include: {
      assignments: { where: { endDate: null }, take: 1 },
      teamMemberships: { where: { endDate: null }, select: { teamId: true } },
    },
  });

  if (!personnel) return null;

  return {
    id: personnel.id,
    departmentId: personnel.assignments[0]?.departmentId ?? null,
    teamIds: personnel.teamMemberships.map((membership) => membership.teamId),
  };
}

export async function assertPersonnelInScope(
  context: ScopeContext,
  personnelId: string,
): Promise<void> {
  if (context.scope === "ALL") return;

  const shape = await loadPersonnelScopeShape(personnelId);

  if (!shape || !isPersonnelInScope(context, shape)) {
    throw outOfScope("คุณไม่มีสิทธิ์เข้าถึงข้อมูลบุคลากรนี้");
  }
}

/** Write guard: the record must be visible *and* the scope must allow editing. */
export async function assertCanManagePersonnel(
  context: ScopeContext,
  personnelId: string,
): Promise<void> {
  if (!canManagePersonnelRecords(context)) {
    throw outOfScope("ขอบเขตข้อมูลของคุณไม่อนุญาตให้แก้ไขข้อมูลบุคลากร");
  }

  await assertPersonnelInScope(context, personnelId);
}

export function assertCanManageDepartment(context: ScopeContext, departmentId: string): void {
  if (!canManageDepartment(context, departmentId)) {
    throw outOfScope("คุณไม่มีสิทธิ์จัดการหน่วยงานนี้");
  }
}

/** Organization-wide operations such as mapping login accounts to personnel. */
export function assertOrganizationWide(context: ScopeContext, message: string): void {
  if (context.scope !== "ALL") {
    throw outOfScope(message);
  }
}
