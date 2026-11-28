import type { Prisma } from "@/generated/prisma/client";
import type { DataScope } from "@/generated/prisma/enums";

/**
 * Resolved data scope for the current user, used to constrain organization data.
 * `departmentIds`/`teamIds` are already expanded (subtree / active memberships).
 *
 * Reading and writing have different rules: SELF and TEAM may *see* their own
 * unit, but only ALL and DEPARTMENT may change structure or personnel. A TEAM
 * scope may additionally manage the members of teams it leads.
 */
export interface ScopeContext {
  scope: DataScope;
  personnelId: string | null;
  departmentIds: string[];
  teamIds: string[];
  /** Teams where the user currently is the leader. */
  ledTeamIds?: string[];
}

export const EMPTY_SCOPE: ScopeContext = {
  scope: "SELF",
  personnelId: null,
  departmentIds: [],
  teamIds: [],
};

const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

export function isAllScope(context: ScopeContext): boolean {
  return context.scope === "ALL";
}

/** Prisma filter for the personnel list/detail, derived from the scope. */
export function scopePersonnelWhere(context: ScopeContext): Prisma.PersonnelWhereInput {
  switch (context.scope) {
    case "ALL":
      return {};
    case "DEPARTMENT":
      return {
        assignments: {
          some: { endDate: null, departmentId: { in: context.departmentIds } },
        },
      };
    case "TEAM":
      return {
        teamMemberships: {
          some: { endDate: null, teamId: { in: context.teamIds } },
        },
      };
    case "SELF":
    default:
      return { id: context.personnelId ?? NO_MATCH_ID };
  }
}

/** Prisma filter for teams the scope may see. */
export function scopeTeamWhere(context: ScopeContext): Prisma.TeamWhereInput {
  if (context.scope === "ALL") return {};
  if (context.scope === "DEPARTMENT") return { departmentId: { in: context.departmentIds } };
  return { id: { in: context.teamIds } };
}

export interface PersonnelScopeShape {
  id: string;
  departmentId: string | null;
  teamIds: readonly string[];
}

/** Pure visibility check used by detail pages/actions after loading a record. */
export function isPersonnelInScope(context: ScopeContext, person: PersonnelScopeShape): boolean {
  switch (context.scope) {
    case "ALL":
      return true;
    case "DEPARTMENT":
      return person.departmentId !== null && context.departmentIds.includes(person.departmentId);
    case "TEAM":
      return person.teamIds.some((teamId) => context.teamIds.includes(teamId));
    case "SELF":
    default:
      return context.personnelId !== null && context.personnelId === person.id;
  }
}

export function isDepartmentInScope(context: ScopeContext, departmentId: string): boolean {
  return context.scope === "ALL" || context.departmentIds.includes(departmentId);
}

export function isTeamInScope(
  context: ScopeContext,
  teamDepartmentId: string,
  teamId: string,
): boolean {
  if (context.scope === "ALL") return true;
  if (context.scope === "DEPARTMENT") return context.departmentIds.includes(teamDepartmentId);
  return context.teamIds.includes(teamId);
}

/** May the scope change departments, their teams and their personnel? */
export function canManageDepartment(context: ScopeContext, departmentId: string): boolean {
  if (context.scope === "ALL") return true;
  return context.scope === "DEPARTMENT" && context.departmentIds.includes(departmentId);
}

export function canManageTeamMembers(
  context: ScopeContext,
  teamDepartmentId: string,
  teamId: string,
): boolean {
  if (canManageDepartment(context, teamDepartmentId)) return true;
  return context.scope === "TEAM" && (context.ledTeamIds ?? []).includes(teamId);
}

export function canManagePersonnelRecords(context: ScopeContext): boolean {
  return context.scope === "ALL" || context.scope === "DEPARTMENT";
}
