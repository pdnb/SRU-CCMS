/**
 * Budget items and every movement of money. All writes happen under the plan's
 * row lock; PostgreSQL triggers enforce the same balance rules again.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import type { BudgetTransactionType } from "@/generated/prisma/enums";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { collectDescendantIds } from "@/modules/organization/hierarchy";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  auditBudget,
  itemNotFound,
  lockBudgetPlan,
  type LockedBudgetPlan,
} from "@/modules/project-budget/budget-transaction";
import { allocatedOfPlan } from "@/modules/project-budget/plan-service";
import {
  budgetBlockReason,
  budgetHeadroom,
  money,
  planCapabilities,
  transactionDateProblem,
  type BudgetBlockReason,
} from "@/modules/project-budget/rules";
import type { BudgetItemInput, NewBudgetItemInput } from "@/modules/project-budget/schemas";
import { changedFields, orDuplicate, transaction, type Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, invalid, requireCan } from "@/modules/work-management/errors";
import { OPEN_PROJECT_STATUSES } from "@/modules/work-management/planning-rules";

const MANAGE = "budget.plans.manage";
const SPEND = "budget.expenditures.record";

const BLOCKED: Readonly<Record<BudgetBlockReason, { code: string; text: string }>> = {
  EXCEEDS_AVAILABLE: { code: "INSUFFICIENT_BUDGET", text: "งบคงเหลือไม่พอ เบิกได้อีก" },
  EXCEEDS_UNSPENT: { code: "EXCEEDS_UNSPENT", text: "ลดหรือโอนได้ไม่เกินยอดคงเหลือ" },
  EXCEEDS_CEILING: { code: "EXCEEDS_CEILING", text: "เกินวงเงินแผน จัดสรรได้อีก" },
  EXCEEDS_SPENT: { code: "EXCEEDS_SPENT", text: "เกินยอดเบิกจ่ายของรายการ" },
};

interface Entry {
  type: BudgetTransactionType;
  amount: string;
  description: string;
  transactionDate?: Date;
  documentNo?: string;
  transferId?: string;
  reversesId?: string;
}

/** Validates the balance, then appends to the ledger (which updates the item). */
async function postEntry(
  tx: Tx,
  locked: LockedBudgetPlan,
  itemId: string,
  actor: ActorContext,
  entry: Entry,
): Promise<string> {
  const item = await tx.budgetItem.findUniqueOrThrow({ where: { id: itemId } });
  const figures = {
    planTotal: locked.plan.totalAmount,
    planAllocated: await allocatedOfPlan(tx, locked.plan.id),
    itemAllocated: item.allocatedAmount,
    itemSpent: item.spentAmount,
  };
  const reason = budgetBlockReason(entry.type, entry.amount, figures);
  if (reason) {
    const { code, text } = BLOCKED[reason];
    throw conflict(code, `${text} ${budgetHeadroom(entry.type, figures)} บาท`);
  }

  const row = await tx.budgetTransaction.create({
    data: {
      ...entry,
      amount: money(entry.amount),
      transactionDate: entry.transactionDate ?? todayInBangkok(),
      itemId,
      createdById: actor.actorUserId,
    },
  });
  return row.id;
}

function assertAllocatable(locked: LockedBudgetPlan): void {
  if (!planCapabilities(locked.plan.status).allocatable) {
    throw conflict("PLAN_LOCKED", "แผนที่ปิดหรือยกเลิกแล้วเปลี่ยนการจัดสรรไม่ได้");
  }
}

/** Finds the item's plan before locking it; authority is checked under the lock. */
async function planIdOfItem(itemId: string): Promise<string> {
  const item = await prisma.budgetItem.findUnique({
    where: { id: itemId },
    select: { planId: true },
  });
  if (!item) throw itemNotFound();
  return item.planId;
}

/** Runs a change to one item under its plan's lock. */
async function withItem<T>(
  itemId: string,
  context: WorkContext,
  permission: typeof MANAGE | typeof SPEND,
  run: (
    tx: Tx,
    locked: LockedBudgetPlan,
    item: { id: string; name: string; categoryId: string; projectId: string | null },
  ) => Promise<T>,
): Promise<T> {
  requireCan(context, permission);
  const planId = await planIdOfItem(itemId);

  return transaction(async (tx) => {
    const locked = await lockBudgetPlan(tx, planId, context, permission);
    return run(tx, locked, await tx.budgetItem.findUniqueOrThrow({ where: { id: itemId } }));
  });
}

async function assertCategory(tx: Tx, categoryId: string): Promise<void> {
  const category = await tx.budgetCategory.findUnique({ where: { id: categoryId } });
  if (!category?.isActive) {
    throw invalid("CATEGORY_INACTIVE", "ไม่พบหมวดรายจ่ายที่เลือก หรือถูกปิดใช้งานแล้ว");
  }
}

/** A plan funds open projects of its own department or the units below it. */
async function assertProject(tx: Tx, departmentId: string, projectId: string): Promise<void> {
  const project = await tx.project.findUnique({ where: { id: projectId } });
  const departments = await tx.department.findMany({ select: { id: true, parentId: true } });
  const units = [departmentId, ...collectDescendantIds(departmentId, departments)];

  if (
    !project ||
    !units.includes(project.departmentId) ||
    !OPEN_PROJECT_STATUSES.includes(project.status)
  ) {
    throw invalid("PROJECT_NOT_ALLOWED", "ผูกได้เฉพาะโครงการที่ยังไม่สิ้นสุดของหน่วยงานเจ้าของแผนหรือหน่วยย่อย");
  }
}

const duplicateItem = <T>(run: () => Promise<T>) =>
  orDuplicate("DUPLICATE_BUDGET_ITEM", "แผนนี้มีรายการชื่อนี้แล้ว", run);

export async function createBudgetItem(
  planId: string,
  input: NewBudgetItemInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireCan(context, MANAGE);

  return duplicateItem(() =>
    transaction(async (tx) => {
      const locked = await lockBudgetPlan(tx, planId, context, MANAGE);
      assertAllocatable(locked);
      const projectId = input.projectId ?? null;
      await assertCategory(tx, input.categoryId);
      if (projectId) await assertProject(tx, locked.plan.departmentId, projectId);

      const item = await tx.budgetItem.create({
        data: { planId, categoryId: input.categoryId, projectId, name: input.name },
      });
      if (input.initialAmount) {
        await postEntry(tx, locked, item.id, actor, {
          type: "ALLOCATION",
          amount: input.initialAmount,
          description: "จัดสรรเมื่อสร้างรายการ",
        });
      }
      await auditBudget(tx, actor, "budget.item.created", planId, {
        itemId: item.id,
        name: item.name,
        initialAmount: input.initialAmount ?? null,
      });
      return item.id;
    }),
  );
}

export async function updateBudgetItem(
  itemId: string,
  input: BudgetItemInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  await duplicateItem(() =>
    withItem(itemId, context, MANAGE, async (tx, locked, item) => {
      assertAllocatable(locked);
      const data = {
        categoryId: input.categoryId,
        projectId: input.projectId ?? null,
        name: input.name,
      };
      const newCategory = data.categoryId !== item.categoryId;
      const newProject = data.projectId !== item.projectId;

      if (newCategory || newProject) {
        const spent = await tx.budgetTransaction.count({
          where: { itemId, type: "EXPENDITURE" },
        });
        if (spent > 0) {
          throw conflict("ITEM_HAS_SPENDING", "รายการที่เคยเบิกจ่ายแล้ว เปลี่ยนหมวดหรือโครงการไม่ได้");
        }
      }
      if (newCategory) await assertCategory(tx, data.categoryId);
      if (newProject && data.projectId) {
        await assertProject(tx, locked.plan.departmentId, data.projectId);
      }

      await tx.budgetItem.update({ where: { id: itemId }, data });
      await auditBudget(tx, actor, "budget.item.updated", locked.plan.id, {
        itemId,
        ...changedFields(item, data),
      });
    }),
  );
}

async function adjust(
  type: "ALLOCATION" | "REDUCTION",
  itemId: string,
  input: { amount: string; description: string },
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  await withItem(itemId, context, MANAGE, async (tx, locked, item) => {
    assertAllocatable(locked);
    await postEntry(tx, locked, itemId, actor, { type, ...input });
    await auditBudget(
      tx,
      actor,
      type === "ALLOCATION" ? "budget.allocation.added" : "budget.allocation.reduced",
      locked.plan.id,
      { itemId, name: item.name, amount: money(input.amount) },
    );
  });
}

export const allocateBudget = (
  itemId: string,
  input: { amount: string; description: string },
  actor: ActorContext,
  context: WorkContext,
) => adjust("ALLOCATION", itemId, input, actor, context);

export const reduceAllocation = (
  itemId: string,
  input: { amount: string; description: string },
  actor: ActorContext,
  context: WorkContext,
) => adjust("REDUCTION", itemId, input, actor, context);

export async function transferBudget(
  input: { fromItemId: string; toItemId: string; amount: string; description: string },
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  const { fromItemId, toItemId, amount, description } = input;

  await withItem(fromItemId, context, MANAGE, async (tx, locked, from) => {
    assertAllocatable(locked);
    const to = await tx.budgetItem.findUnique({ where: { id: toItemId } });
    if (!to || to.planId !== locked.plan.id || to.id === from.id) {
      throw invalid("INVALID_TRANSFER", "โอนได้ระหว่างสองรายการในแผนเดียวกันเท่านั้น");
    }

    const transferId = randomUUID();
    // Out first, so the plan never exceeds its ceiling between the two legs.
    await postEntry(tx, locked, from.id, actor, {
      type: "TRANSFER_OUT",
      amount,
      description,
      transferId,
    });
    await postEntry(tx, locked, to.id, actor, {
      type: "TRANSFER_IN",
      amount,
      description,
      transferId,
    });
    await auditBudget(tx, actor, "budget.allocation.transferred", locked.plan.id, {
      from: from.name,
      to: to.name,
      amount: money(amount),
    });
  });
}

export async function recordExpenditure(
  itemId: string,
  input: { amount: string; transactionDate: Date; documentNo: string; description: string },
  actor: ActorContext,
  context: WorkContext,
  today: Date = todayInBangkok(),
): Promise<string> {
  return withItem(itemId, context, SPEND, async (tx, locked, item) => {
    if (!planCapabilities(locked.plan.status).spendable) {
      throw conflict("PLAN_NOT_ACTIVE", "เบิกจ่ายได้เฉพาะแผนที่อยู่ระหว่างใช้งาน");
    }
    if (item.projectId) {
      await tx.$queryRaw`SELECT id FROM projects WHERE id = ${item.projectId}::uuid FOR SHARE`;
      const project = await tx.project.findUniqueOrThrow({ where: { id: item.projectId } });
      if (project.status === "CANCELLED") {
        throw conflict("PROJECT_CANCELLED", "โครงการของรายการนี้ถูกยกเลิกแล้ว");
      }
    }

    const problem = transactionDateProblem(input.transactionDate, locked.year, today);
    if (problem === "OUTSIDE_FISCAL_YEAR") {
      throw invalid("DATE_OUTSIDE_FISCAL_YEAR", "วันที่เบิกจ่ายอยู่นอกปีงบประมาณของแผน");
    }
    if (problem === "IN_FUTURE") {
      throw invalid("DATE_IN_FUTURE", "วันที่เบิกจ่ายต้องไม่เป็นวันในอนาคต");
    }

    const id = await postEntry(tx, locked, itemId, actor, { type: "EXPENDITURE", ...input });
    await auditBudget(tx, actor, "budget.expenditure.recorded", locked.plan.id, {
      transactionId: id,
      name: item.name,
      amount: money(input.amount),
      documentNo: input.documentNo,
    });
    return id;
  });
}

/** Cancels one expenditure in full; both entries stay in the ledger. */
export async function reverseExpenditure(
  transactionId: string,
  input: { reason: string },
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, MANAGE);
  const original = await prisma.budgetTransaction.findUnique({ where: { id: transactionId } });
  if (!original) throw itemNotFound();

  await withItem(original.itemId, context, MANAGE, async (tx, locked, item) => {
    if (original.type !== "EXPENDITURE") {
      throw conflict("NOT_AN_EXPENDITURE", "ยกเลิกได้เฉพาะรายการเบิกจ่าย");
    }
    if (await tx.budgetTransaction.findUnique({ where: { reversesId: transactionId } })) {
      throw conflict("ALREADY_REVERSED", "รายการเบิกจ่ายนี้ถูกยกเลิกแล้ว");
    }
    if (!planCapabilities(locked.plan.status).spendable) {
      throw conflict("PLAN_NOT_ACTIVE", "ยกเลิกการเบิกจ่ายได้เฉพาะแผนที่อยู่ระหว่างใช้งาน");
    }

    await postEntry(tx, locked, item.id, actor, {
      type: "REVERSAL",
      amount: money(original.amount),
      description: input.reason,
      documentNo: original.documentNo ?? undefined,
      reversesId: transactionId,
    });
    await auditBudget(tx, actor, "budget.expenditure.reversed", locked.plan.id, {
      transactionId,
      name: item.name,
      amount: money(original.amount),
      reason: input.reason,
    });
  });
}
