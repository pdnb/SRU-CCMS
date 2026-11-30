/** Who may see and act on KPI targets (ADR-0009 §5, §9). Pure. */
import type { Prisma } from "@/generated/prisma/client";
import type { PermissionCode } from "@/modules/identity/permissions";
import { canActOnDepartment, NO_MATCH_ID } from "@/modules/service-shared/records";
import { can, scopeFor, type WorkContext } from "@/modules/work-management/access";

/** An organisation-wide target needs organisation-wide authority. */
export function canActOnTarget(
  context: WorkContext,
  permission: PermissionCode,
  departmentId: string | null,
): boolean {
  if (departmentId === null) return scopeFor(context, permission) === "ALL";
  return canActOnDepartment(context, permission, departmentId);
}

/** Organisation targets are open to every KPI reader. */
export function visibleTargetWhere(context: WorkContext): Prisma.KpiTargetWhereInput {
  if (!can(context, "kpi.reports.read")) return { id: NO_MATCH_ID };

  const scope = scopeFor(context, "kpi.reports.read");
  if (scope === "ALL") return {};

  return {
    OR: [
      { departmentId: null },
      { departmentId: { in: scope === "DEPARTMENT" ? [...context.departmentIds] : [] } },
    ],
  };
}
