import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { FundingSource } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import {
  budgetCovers,
  canViewBudget,
  visibleBudgetPlanWhere,
} from "@/modules/project-budget/access";
import { planNotFound } from "@/modules/project-budget/budget-transaction";
import {
  APPROVED_PLAN_STATUSES,
  money,
  planCapabilities,
  subtractMoney,
  summarizeBudget,
  sumMoney,
  type ItemAmounts,
} from "@/modules/project-budget/rules";
import type { BudgetPlanListQuery } from "@/modules/project-budget/schemas";
import { pageResult, pageWindow } from "@/modules/service-shared/schemas";
import { can, type WorkContext } from "@/modules/work-management/access";
import { requireCan } from "@/modules/work-management/errors";
import { userName } from "@/modules/work-management/task-query-service";

const TRANSACTION_LIMIT = 200;

export async function queryBudgetPlans(context: WorkContext, query: BudgetPlanListQuery) {
  requireCan(context, "budget.plans.read");
  const filters: Prisma.BudgetPlanWhereInput[] = [visibleBudgetPlanWhere(context)];
  if (query.fiscalYearId) filters.push({ fiscalYearId: query.fiscalYearId });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.fundingSource !== "ALL") filters.push({ fundingSource: query.fundingSource });
  if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.q) {
    filters.push({
      OR: [
        { code: { contains: query.q, mode: "insensitive" } },
        { name: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.BudgetPlanWhereInput = { AND: filters };

  const [plans, total] = await Promise.all([
    prisma.budgetPlan.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { code: "asc" }],
      ...pageWindow(query),
      include: {
        fiscalYear: { select: { year: true } },
        department: { select: { name: true } },
        items: { select: { allocatedAmount: true, spentAmount: true } },
      },
    }),
    prisma.budgetPlan.count({ where }),
  ]);

  return pageResult(
    plans.map((plan) => ({
      id: plan.id,
      code: plan.code,
      name: plan.name,
      status: plan.status,
      fundingSource: plan.fundingSource,
      fiscalYear: plan.fiscalYear.year,
      departmentName: plan.department.name,
      summary: summarizeBudget(plan.totalAmount, plan.items),
    })),
    total,
    query,
  );
}

export async function getBudgetPlanDetail(planId: string, context: WorkContext) {
  const plan = await prisma.budgetPlan.findUnique({
    where: { id: planId },
    include: {
      fiscalYear: true,
      department: { select: { name: true } },
      createdBy: userName,
      items: {
        orderBy: [{ category: { sortOrder: "asc" } }, { name: "asc" }],
        include: {
          category: { select: { name: true } },
          project: { select: { id: true, code: true, name: true } },
          _count: { select: { transactions: { where: { type: "EXPENDITURE" } } } },
        },
      },
    },
  });
  if (!plan || !can(context, "budget.plans.read") || !canViewBudget(context, plan.departmentId)) {
    throw planNotFound();
  }

  const [transactions, transactionTotal, activity] = await Promise.all([
    prisma.budgetTransaction.findMany({
      where: { item: { planId } },
      // uuid(7) ids are time-ordered, which keeps entries of one request in order.
      orderBy: { id: "desc" },
      take: TRANSACTION_LIMIT,
      include: {
        item: { select: { name: true } },
        reversedBy: { select: { id: true } },
        createdBy: userName,
      },
    }),
    prisma.budgetTransaction.count({ where: { item: { planId } } }),
    prisma.auditLog.findMany({
      where: { entityType: "budget_plan", entityId: planId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
      include: { actor: userName },
    }),
  ]);

  const open = !plan.fiscalYear.isClosed;
  const capabilities = planCapabilities(plan.status);
  const manages = budgetCovers(context, "budget.plans.manage", plan.departmentId);

  return {
    plan: {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      status: plan.status,
      departmentId: plan.departmentId,
      departmentName: plan.department.name,
      fiscalYearId: plan.fiscalYearId,
      fiscalYear: plan.fiscalYear.year,
      fiscalYearClosed: plan.fiscalYear.isClosed,
      fundingSource: plan.fundingSource,
      fundingSourceName: plan.fundingSourceName,
      totalAmount: money(plan.totalAmount),
      note: plan.note,
      createdByName: displayNameOf(plan.createdBy),
      createdAt: plan.createdAt,
    },
    summary: summarizeBudget(plan.totalAmount, plan.items),
    items: plan.items.map((item) => ({
      id: item.id,
      name: item.name,
      categoryId: item.categoryId,
      categoryName: item.category.name,
      project: item.project,
      allocated: money(item.allocatedAmount),
      spent: money(item.spentAmount),
      remaining: subtractMoney(item.allocatedAmount, item.spentAmount),
      hasSpending: item._count.transactions > 0,
    })),
    transactions: transactions.map((row) => ({
      id: row.id,
      itemName: row.item.name,
      type: row.type,
      amount: money(row.amount),
      transactionDate: row.transactionDate,
      documentNo: row.documentNo,
      description: row.description,
      createdByName: displayNameOf(row.createdBy),
      createdAt: row.createdAt,
      reversed: row.reversedBy !== null,
    })),
    transactionTotal,
    activity: activity.map((row) => ({
      id: row.id,
      action: row.action,
      actorName: row.actor ? displayNameOf(row.actor) : "ระบบ",
      at: row.createdAt,
    })),
    canManage: open && manages,
    canAllocate: open && manages && capabilities.allocatable,
    canReverse: open && manages && capabilities.spendable,
    canSpend:
      open &&
      capabilities.spendable &&
      budgetCovers(context, "budget.expenditures.record", plan.departmentId),
  };
}

interface Group {
  items: ItemAmounts[];
}

function collect<K, T extends Group>(
  map: Map<K, T>,
  key: K,
  create: () => T,
  item: ItemAmounts,
): void {
  const group = map.get(key) ?? create();
  group.items.push(item);
  map.set(key, group);
}

const lineTotals = (items: ItemAmounts[]) => {
  const allocated = sumMoney(items.map((item) => item.allocatedAmount));
  const spent = sumMoney(items.map((item) => item.spentAmount));
  return { allocated, spent, remaining: subtractMoney(allocated, spent) };
};

const SOURCE_ORDER: readonly FundingSource[] = ["GOVERNMENT", "REVENUE", "OTHER"];

/** Approved (active or closed) plans of one fiscal year, within the viewer's units. */
export async function getBudgetReport(
  fiscalYearId: string,
  context: WorkContext,
  filter: { departmentId?: string } = {},
) {
  requireCan(context, "budget.plans.read");
  const plans = await prisma.budgetPlan.findMany({
    where: {
      AND: [
        visibleBudgetPlanWhere(context),
        { fiscalYearId, status: { in: [...APPROVED_PLAN_STATUSES] } },
        filter.departmentId ? { departmentId: filter.departmentId } : {},
      ],
    },
    include: {
      items: {
        include: {
          category: { select: { id: true, name: true, sortOrder: true } },
          project: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  const items = plans.flatMap((plan) => plan.items);
  const categories = new Map<string, Group & { name: string; sortOrder: number }>();
  const projects = new Map<string, Group & { code: string; name: string }>();

  for (const item of items) {
    collect(
      categories,
      item.categoryId,
      () => ({ name: item.category.name, sortOrder: item.category.sortOrder, items: [] }),
      item,
    );
    const { project } = item;
    if (project) {
      collect(
        projects,
        project.id,
        () => ({ code: project.code, name: project.name, items: [] }),
        item,
      );
    }
  }

  return {
    planCount: plans.length,
    totals: summarizeBudget(sumMoney(plans.map((plan) => plan.totalAmount)), items),
    bySource: SOURCE_ORDER.flatMap((fundingSource) => {
      const matching = plans.filter((plan) => plan.fundingSource === fundingSource);
      if (matching.length === 0) return [];
      return [
        {
          fundingSource,
          ...summarizeBudget(
            sumMoney(matching.map((plan) => plan.totalAmount)),
            matching.flatMap((plan) => plan.items),
          ),
        },
      ];
    }),
    byCategory: [...categories]
      .sort(([, a], [, b]) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "th"))
      .map(([id, group]) => ({ id, name: group.name, ...lineTotals(group.items) })),
    byProject: [...projects]
      .sort(([, a], [, b]) => a.code.localeCompare(b.code))
      .map(([id, group]) => ({
        id,
        code: group.code,
        name: group.name,
        ...lineTotals(group.items),
      })),
  };
}
