import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import type { BudgetCategoryInput } from "@/modules/project-budget/schemas";
import {
  auditRecord,
  changedFields,
  orDuplicate,
  requireOrganizationWide,
  transaction,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { missing } from "@/modules/work-management/errors";

const PERMISSION = "budget.categories.manage";

const duplicate = <T>(run: () => Promise<T>) =>
  orDuplicate("DUPLICATE_BUDGET_CATEGORY_CODE", "รหัสหมวดรายจ่ายนี้ถูกใช้งานแล้ว", run);

export async function createBudgetCategory(
  input: BudgetCategoryInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireOrganizationWide(context, PERMISSION);

  return duplicate(() =>
    transaction(async (tx) => {
      const category = await tx.budgetCategory.create({ data: input });
      await auditRecord(
        tx,
        actor,
        "budget.category.created",
        "budget_category",
        category.id,
        input,
      );
      return category.id;
    }),
  );
}

export async function updateBudgetCategory(
  categoryId: string,
  input: BudgetCategoryInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireOrganizationWide(context, PERMISSION);

  await duplicate(() =>
    transaction(async (tx) => {
      const before = await tx.budgetCategory.findUnique({ where: { id: categoryId } });
      if (!before) throw missing("BUDGET_CATEGORY_NOT_FOUND", "ไม่พบหมวดรายจ่าย");
      await tx.budgetCategory.update({ where: { id: categoryId }, data: input });
      await auditRecord(
        tx,
        actor,
        "budget.category.updated",
        "budget_category",
        categoryId,
        changedFields(before, input),
      );
    }),
  );
}

export function listBudgetCategories(activeOnly = false) {
  return prisma.budgetCategory.findMany({
    where: activeOnly ? { isActive: true } : {},
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}
