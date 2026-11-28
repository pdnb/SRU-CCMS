/**
 * Budgets belong to a department: only ALL and DEPARTMENT scopes reach them
 * (ADR-0008). Pure, so pages can decide which actions to offer.
 */
import type { Prisma } from "@/generated/prisma/client";
import type { PermissionCode } from "@/modules/identity/permissions";
import { canManageUnit, scopeFor, type WorkContext } from "@/modules/work-management/access";

const VIEWING: readonly PermissionCode[] = [
  "budget.plans.read",
  "budget.plans.manage",
  "budget.expenditures.record",
];

export function budgetCovers(
  context: WorkContext,
  permission: PermissionCode,
  departmentId: string,
): boolean {
  return canManageUnit(context, permission, { departmentId, teamId: null });
}

export function canViewBudget(context: WorkContext, departmentId: string): boolean {
  return VIEWING.some((permission) => budgetCovers(context, permission, departmentId));
}

/** Database form of `canViewBudget`. */
export function visibleBudgetPlanWhere(context: WorkContext): Prisma.BudgetPlanWhereInput {
  const scopes = VIEWING.map((permission) => scopeFor(context, permission));
  if (scopes.includes("ALL")) return {};

  return {
    departmentId: { in: scopes.includes("DEPARTMENT") ? [...context.departmentIds] : [] },
  };
}
