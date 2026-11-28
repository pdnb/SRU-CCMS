import "server-only";
import type { BudgetPlanStatus } from "@/generated/prisma/enums";
import type { ActorContext } from "@/modules/identity/user-service";
import { budgetCovers } from "@/modules/project-budget/access";
import { auditBudget, lockBudgetPlan } from "@/modules/project-budget/budget-transaction";
import {
  BUDGET_PLAN_TRANSITIONS,
  money,
  planCapabilities,
  subtractMoney,
  sumMoney,
} from "@/modules/project-budget/rules";
import type { BudgetPlanInput } from "@/modules/project-budget/schemas";
import {
  changedFields,
  orDuplicate,
  requireActiveDepartment,
  requireOpenFiscalYear,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, invalid, outOfScope, requireCan } from "@/modules/work-management/errors";

const MANAGE = "budget.plans.manage";

const duplicate = <T>(run: () => Promise<T>) =>
  orDuplicate("DUPLICATE_BUDGET_PLAN_CODE", "รหัสแผนงบประมาณนี้ถูกใช้งานแล้ว", run);

function assertCovers(context: WorkContext, departmentId: string): void {
  if (!budgetCovers(context, MANAGE, departmentId)) {
    throw outOfScope("คุณไม่มีสิทธิ์จัดการงบประมาณของหน่วยงานนี้");
  }
}

function toData(input: BudgetPlanInput) {
  const fundingSourceName =
    input.fundingSource === "OTHER" ? (input.fundingSourceName?.trim() ?? "") : null;
  if (fundingSourceName === "") {
    throw invalid("FUNDING_NAME_REQUIRED", "กรุณาระบุชื่อแหล่งเงิน");
  }

  return {
    code: input.code,
    name: input.name,
    fiscalYearId: input.fiscalYearId,
    departmentId: input.departmentId,
    fundingSource: input.fundingSource,
    fundingSourceName,
    totalAmount: money(input.totalAmount),
    note: input.note ?? null,
  };
}

export async function createBudgetPlan(
  input: BudgetPlanInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireCan(context, MANAGE);
  assertCovers(context, input.departmentId);
  const data = toData(input);

  return duplicate(() =>
    transaction(async (tx) => {
      await requireActiveDepartment(tx, data.departmentId);
      await requireOpenFiscalYear(tx, data.fiscalYearId);
      const plan = await tx.budgetPlan.create({
        data: { ...data, createdById: actor.actorUserId },
      });
      await auditBudget(tx, actor, "budget.plan.created", plan.id, {
        code: plan.code,
        totalAmount: data.totalAmount,
      });
      return plan.id;
    }),
  );
}

export const allocatedOfPlan = async (tx: Tx, planId: string): Promise<string> => {
  const items = await tx.budgetItem.findMany({
    where: { planId },
    select: { allocatedAmount: true },
  });
  return sumMoney(items.map((item) => item.allocatedAmount));
};

export async function updateBudgetPlan(
  planId: string,
  input: BudgetPlanInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, MANAGE);
  const data = toData(input);

  await duplicate(() =>
    transaction(async (tx) => {
      const { plan } = await lockBudgetPlan(tx, planId, context, MANAGE);
      if (!planCapabilities(plan.status).allocatable) {
        throw conflict("PLAN_LOCKED", "แผนที่ปิดหรือยกเลิกแล้วแก้ไขไม่ได้");
      }

      const movedUnit = data.departmentId !== plan.departmentId;
      const movedYear = data.fiscalYearId !== plan.fiscalYearId;
      if (movedUnit || movedYear) {
        const bound = await tx.budgetItem.count({
          where: { planId, OR: [{ transactions: { some: {} } }, { projectId: { not: null } }] },
        });
        if (bound > 0) {
          throw conflict(
            "PLAN_HAS_LEDGER",
            "แผนที่มีรายการเคลื่อนไหวหรือผูกโครงการแล้ว เปลี่ยนปีงบประมาณหรือหน่วยงานไม่ได้",
          );
        }
        assertCovers(context, data.departmentId);
        if (movedUnit) await requireActiveDepartment(tx, data.departmentId);
        if (movedYear) await requireOpenFiscalYear(tx, data.fiscalYearId);
      }

      const allocated = await allocatedOfPlan(tx, planId);
      if (subtractMoney(data.totalAmount, allocated).startsWith("-")) {
        throw conflict("CEILING_BELOW_ALLOCATED", `วงเงินต้องไม่น้อยกว่ายอดจัดสรรแล้ว ${allocated} บาท`);
      }

      await tx.budgetPlan.update({ where: { id: planId }, data });
      await auditBudget(
        tx,
        actor,
        "budget.plan.updated",
        planId,
        changedFields({ ...plan, totalAmount: money(plan.totalAmount) }, data),
      );
    }),
  );
}

export async function setBudgetPlanStatus(
  planId: string,
  status: BudgetPlanStatus,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, MANAGE);

  await transaction(async (tx) => {
    const { plan } = await lockBudgetPlan(tx, planId, context, MANAGE);
    if (!BUDGET_PLAN_TRANSITIONS[plan.status].includes(status)) {
      throw conflict("INVALID_STATUS_CHANGE", "ไม่สามารถเปลี่ยนเป็นสถานะนี้ได้");
    }
    if (status === "CANCELLED") {
      const spent = await tx.budgetItem.count({ where: { planId, spentAmount: { gt: 0 } } });
      if (spent > 0) {
        throw conflict("PLAN_HAS_SPENDING", "แผนที่มีการเบิกจ่ายแล้วยกเลิกไม่ได้");
      }
    }

    await tx.budgetPlan.update({ where: { id: planId }, data: { status } });
    await auditBudget(tx, actor, "budget.plan.status_changed", planId, {
      from: plan.status,
      to: status,
    });
  });
}
