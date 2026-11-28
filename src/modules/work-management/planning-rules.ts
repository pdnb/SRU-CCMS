/** Pure rules for work plans and projects. */
import type { ProjectStatus, WorkPlanStatus } from "@/generated/prisma/enums";
import type { PermissionCode } from "@/modules/identity/permissions";
import { scopeFor, type WorkContext } from "@/modules/work-management/access";

export const WORK_PLAN_TRANSITIONS: Readonly<Record<WorkPlanStatus, readonly WorkPlanStatus[]>> = {
  DRAFT: ["ACTIVE", "CANCELLED"],
  ACTIVE: ["CLOSED", "CANCELLED"],
  CLOSED: ["ACTIVE"],
  CANCELLED: [],
};

export const PROJECT_TRANSITIONS: Readonly<Record<ProjectStatus, readonly ProjectStatus[]>> = {
  PLANNING: ["ACTIVE", "CANCELLED"],
  ACTIVE: ["ON_HOLD", "COMPLETED", "CANCELLED"],
  ON_HOLD: ["ACTIVE", "CANCELLED"],
  COMPLETED: ["ACTIVE"],
  CANCELLED: [],
};

export const OPEN_WORK_PLAN_STATUSES: readonly WorkPlanStatus[] = ["DRAFT", "ACTIVE"];

export const OPEN_PROJECT_STATUSES: readonly ProjectStatus[] = ["PLANNING", "ACTIVE", "ON_HOLD"];

/** ALL sees everything; other scopes see their own department and below. */
export function canViewUnitRecords(
  context: WorkContext,
  permission: PermissionCode,
  departmentId: string,
): boolean {
  const scope = scopeFor(context, permission);
  if (scope === null) return false;
  return scope === "ALL" || context.departmentIds.includes(departmentId);
}

/** Plans and projects are departmental, so TEAM and SELF cannot change them. */
export function canManageUnitRecords(
  context: WorkContext,
  permission: PermissionCode,
  departmentId: string,
): boolean {
  const scope = scopeFor(context, permission);
  return (
    scope === "ALL" || (scope === "DEPARTMENT" && context.departmentIds.includes(departmentId))
  );
}

/** Average progress of the tasks that count (drafts and cancelled excluded). */
export function rollupProgress(tasks: ReadonlyArray<{ status: string; progress: number }>): {
  total: number;
  completed: number;
  progress: number;
} {
  const counted = tasks.filter((task) => task.status !== "CANCELLED" && task.status !== "DRAFT");
  const sum = counted.reduce((total, task) => total + task.progress, 0);

  return {
    total: counted.length,
    completed: counted.filter((task) => task.status === "COMPLETED").length,
    progress: counted.length === 0 ? 0 : Math.round(sum / counted.length),
  };
}
