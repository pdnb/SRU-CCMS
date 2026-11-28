/** Locking, lookup and auditing shared by the budget services. */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { PermissionCode } from "@/modules/identity/permissions";
import type { ActorContext } from "@/modules/identity/user-service";
import { budgetCovers, canViewBudget } from "@/modules/project-budget/access";
import { auditRecord, requireOpenFiscalYear, type Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { missing, outOfScope } from "@/modules/work-management/errors";

export const planNotFound = () => missing("BUDGET_PLAN_NOT_FOUND", "ไม่พบแผนงบประมาณที่ระบุ");
export const itemNotFound = () => missing("BUDGET_ITEM_NOT_FOUND", "ไม่พบรายการงบประมาณที่ระบุ");

/**
 * Every change to a plan or its money starts here. The row lock serialises
 * balance checks, so two requests cannot both pass against the same balance.
 */
export async function lockBudgetPlan(
  tx: Tx,
  planId: string,
  context: WorkContext,
  permission: PermissionCode,
) {
  await tx.$queryRaw`SELECT id FROM budget_plans WHERE id = ${planId}::uuid FOR UPDATE`;
  const plan = await tx.budgetPlan.findUnique({ where: { id: planId } });
  if (!plan || !canViewBudget(context, plan.departmentId)) throw planNotFound();
  if (!budgetCovers(context, permission, plan.departmentId)) {
    throw outOfScope("แผนงบประมาณนี้อยู่นอกขอบเขตข้อมูลของคุณ");
  }

  return { plan, year: await requireOpenFiscalYear(tx, plan.fiscalYearId) };
}

export type LockedBudgetPlan = Awaited<ReturnType<typeof lockBudgetPlan>>;

export function auditBudget(
  tx: Tx,
  actor: ActorContext,
  action: string,
  planId: string,
  changes?: Prisma.InputJsonValue,
): Promise<void> {
  return auditRecord(tx, actor, action, "budget_plan", planId, changes);
}
