/**
 * Work management authorization rules (ADR-0006). Pure: services load the
 * context from the database and call these; pages use the same functions to
 * decide which actions to offer.
 *
 * Unlike the organization module, the scope of each permission is derived only
 * from the role assignments that grant that permission, so an unrelated broad
 * role never widens authority.
 */
import type { Prisma } from "@/generated/prisma/client";
import type { ApproverType, DataScope } from "@/generated/prisma/enums";
import { hasPermission, strongestScope, type PermissionCode } from "@/modules/identity/permissions";

export interface WorkGrant {
  roleCode: string;
  scope: DataScope;
  permissions: readonly string[];
}

export interface WorkContext {
  userId: string;
  /** Set only for a linked, ACTIVE personnel record. */
  personnelId: string | null;
  /**
   * The user's personnel record whatever its status. It grants nothing; it only
   * stops people approving work they are responsible for.
   */
  selfPersonnelId: string | null;
  grants: readonly WorkGrant[];
  /** Current department and its subtree. */
  departmentIds: readonly string[];
  /** Teams the user currently belongs to. */
  teamIds: readonly string[];
  /** Teams the user currently leads. */
  ledTeamIds: readonly string[];
}

export interface TaskAccessShape {
  departmentId: string;
  teamId: string | null;
  createdById: string;
  /** Current assignees only. */
  assigneePersonnelIds: readonly string[];
}

export type UnitShape = Pick<TaskAccessShape, "departmentId" | "teamId">;

const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

function widest(grants: readonly WorkGrant[]): DataScope | null {
  return grants.length === 0 ? null : strongestScope(grants.map((grant) => grant.scope));
}

function grantsWith(context: WorkContext, permission: PermissionCode): WorkGrant[] {
  return context.grants.filter((grant) => hasPermission(grant.permissions, permission));
}

export function can(context: WorkContext, permission: PermissionCode): boolean {
  return grantsWith(context, permission).length > 0;
}

export function scopeFor(context: WorkContext, permission: PermissionCode): DataScope | null {
  return widest(grantsWith(context, permission));
}

/** Authority to change or approve work belonging to a unit. */
function scopeCoversForWrite(
  context: WorkContext,
  scope: DataScope | null,
  unit: UnitShape,
): boolean {
  switch (scope) {
    case "ALL":
      return true;
    case "DEPARTMENT":
      return context.departmentIds.includes(unit.departmentId);
    case "TEAM":
      return unit.teamId !== null && context.ledTeamIds.includes(unit.teamId);
    default:
      return false;
  }
}

export function canManageUnit(
  context: WorkContext,
  permission: PermissionCode,
  unit: UnitShape,
): boolean {
  return scopeCoversForWrite(context, scopeFor(context, permission), unit);
}

export const canManageTask = canManageUnit;

export function isAssignee(context: WorkContext, task: TaskAccessShape): boolean {
  return context.personnelId !== null && task.assigneePersonnelIds.includes(context.personnelId);
}

export function canViewTask(context: WorkContext, task: TaskAccessShape): boolean {
  const readScope = scopeFor(context, "work.tasks.read");
  if (readScope === null) return false;

  if (task.createdById === context.userId || isAssignee(context, task)) return true;
  if (readScope === "ALL") return true;
  if (readScope === "DEPARTMENT" && context.departmentIds.includes(task.departmentId)) return true;
  if (readScope === "TEAM" && task.teamId !== null && context.teamIds.includes(task.teamId)) {
    return true;
  }
  // Whoever may approve a task must be able to open it.
  return canManageUnit(context, "work.tasks.review", task);
}

/** Database form of `canViewTask`; integration tests keep the two consistent. */
export function visibleTaskWhere(context: WorkContext): Prisma.TaskWhereInput {
  const readScope = scopeFor(context, "work.tasks.read");
  if (readScope === null) return { id: NO_MATCH_ID };
  if (readScope === "ALL") return {};

  const reviewScope = scopeFor(context, "work.tasks.review");
  if (reviewScope === "ALL") return {};

  const any: Prisma.TaskWhereInput[] = [{ createdById: context.userId }];

  if (context.personnelId) {
    any.push({ assignees: { some: { personnelId: context.personnelId, removedAt: null } } });
  }
  if (readScope === "DEPARTMENT" || reviewScope === "DEPARTMENT") {
    any.push({ departmentId: { in: [...context.departmentIds] } });
  }
  if (readScope === "TEAM") any.push({ teamId: { in: [...context.teamIds] } });
  if (reviewScope === "TEAM") any.push({ teamId: { in: [...context.ledTeamIds] } });

  return { OR: any };
}

export type ApprovalBlockReason = "NOT_ELIGIBLE" | "OWN_WORK" | "ALREADY_DECIDED";

export interface ApprovalRequest {
  step: { approverType: ApproverType; roleCode: string | null };
  task: TaskAccessShape;
  submittedById: string;
  /** Users who already decided an earlier step of this round. */
  previousDeciderIds: readonly string[];
}

/** `null` means the user may decide this approval step. */
export function approvalBlockReason(
  context: WorkContext,
  request: ApprovalRequest,
): ApprovalBlockReason | null {
  const reviewGrants = grantsWith(context, "work.tasks.review");
  const relevant =
    request.step.approverType === "ROLE"
      ? reviewGrants.filter((grant) => grant.roleCode === request.step.roleCode)
      : reviewGrants;

  if (!scopeCoversForWrite(context, widest(relevant), request.task)) return "NOT_ELIGIBLE";

  const responsible =
    context.selfPersonnelId !== null &&
    request.task.assigneePersonnelIds.includes(context.selfPersonnelId);
  if (request.submittedById === context.userId || responsible) return "OWN_WORK";

  return request.previousDeciderIds.includes(context.userId) ? "ALREADY_DECIDED" : null;
}
