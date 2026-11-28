/**
 * Who may see and verify workload records (ADR-0008). Built on the Phase 4
 * `WorkContext`, so each permission's scope comes only from the roles granting it.
 */
import type { Prisma } from "@/generated/prisma/client";
import type { PermissionCode } from "@/modules/identity/permissions";
import { can, scopeFor, type WorkContext } from "@/modules/work-management/access";

export interface RecordShape {
  /** Owner of the record. */
  personnelId: string;
  /** The owner's department on the activity date. */
  departmentId: string;
  /** Teams the owner currently belongs to. */
  ownerTeamIds: readonly string[];
}

const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

export const WORKLOAD_PERMISSIONS = [
  "workload.records.record",
  "workload.records.read",
  "workload.records.verify",
] as const satisfies readonly PermissionCode[];

export function canUseWorkload(context: WorkContext): boolean {
  return WORKLOAD_PERMISSIONS.some((permission) => can(context, permission));
}

export function isOwnRecord(context: WorkContext, record: { personnelId: string }): boolean {
  return context.selfPersonnelId !== null && record.personnelId === context.selfPersonnelId;
}

function scopeCovers(
  context: WorkContext,
  permission: PermissionCode,
  record: RecordShape,
): boolean {
  switch (scopeFor(context, permission)) {
    case "ALL":
      return true;
    case "DEPARTMENT":
      return context.departmentIds.includes(record.departmentId);
    case "TEAM":
      return record.ownerTeamIds.some((teamId) => context.ledTeamIds.includes(teamId));
    default:
      return false;
  }
}

export function canViewRecord(context: WorkContext, record: RecordShape): boolean {
  if (!canUseWorkload(context)) return false;

  return (
    isOwnRecord(context, record) ||
    scopeCovers(context, "workload.records.read", record) ||
    scopeCovers(context, "workload.records.verify", record)
  );
}

function scopeWhere(
  context: WorkContext,
  permission: PermissionCode,
): Prisma.WorkloadRecordWhereInput[] | "all" {
  switch (scopeFor(context, permission)) {
    case "ALL":
      return "all";
    case "DEPARTMENT":
      return [{ departmentId: { in: [...context.departmentIds] } }];
    case "TEAM":
      return [
        {
          personnel: {
            teamMemberships: { some: { teamId: { in: [...context.ledTeamIds] }, endDate: null } },
          },
        },
      ];
    default:
      return [];
  }
}

const nothing: Prisma.WorkloadRecordWhereInput = { id: NO_MATCH_ID };

/** Database form of `canViewRecord`; integration tests keep the two consistent. */
export function visibleRecordWhere(context: WorkContext): Prisma.WorkloadRecordWhereInput {
  if (!canUseWorkload(context)) return nothing;

  const read = scopeWhere(context, "workload.records.read");
  const verify = scopeWhere(context, "workload.records.verify");
  // An empty object inside OR matches nothing in Prisma, so return it directly.
  if (read === "all" || verify === "all") return {};

  const own = context.selfPersonnelId ? [{ personnelId: context.selfPersonnelId }] : [];
  const any = [...own, ...read, ...verify];
  return any.length === 0 ? nothing : { OR: any };
}

/** Records of other people that fall inside the verification scope. */
export function verifiableRecordWhere(context: WorkContext): Prisma.WorkloadRecordWhereInput {
  const scope = scopeWhere(context, "workload.records.verify");
  const filters: Prisma.WorkloadRecordWhereInput[] = [];

  if (scope !== "all") filters.push(scope.length === 0 ? nothing : { OR: scope });
  if (context.selfPersonnelId) filters.push({ personnelId: { not: context.selfPersonnelId } });
  filters.push({ approvals: { none: { status: "PENDING", submittedById: context.userId } } });

  return { AND: filters };
}

export type VerifyBlockReason = "NOT_ELIGIBLE" | "OWN_RECORD";

/** `null` means the user may decide this submission. */
export function verifyBlockReason(
  context: WorkContext,
  record: RecordShape,
  submittedById: string,
): VerifyBlockReason | null {
  if (!scopeCovers(context, "workload.records.verify", record)) return "NOT_ELIGIBLE";

  return isOwnRecord(context, record) || submittedById === context.userId ? "OWN_RECORD" : null;
}
