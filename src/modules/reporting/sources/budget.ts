import "server-only";
import { prisma } from "@/lib/db/prisma";
import { visibleBudgetPlanWhere } from "@/modules/project-budget/access";
import { FUNDING_SOURCE_LABELS } from "@/modules/project-budget/labels";
import {
  APPROVED_PLAN_STATUSES,
  money,
  subtractMoney,
  sumMoney,
  summarizeBudget,
} from "@/modules/project-budget/rules";
import type { ReportColumn, ReportRow } from "@/modules/reporting/model";
import { inUnit, type ReportScope } from "@/modules/reporting/report-scope";
import type { WorkContext } from "@/modules/work-management/access";

export async function fetchBudgetPlans(scope: ReportScope, context: WorkContext) {
  return prisma.budgetPlan.findMany({
    where: {
      AND: [
        visibleBudgetPlanWhere(context),
        {
          ...inUnit(scope.departmentIds),
          fiscalYearId: scope.fiscalYear.id,
          status: { in: [...APPROVED_PLAN_STATUSES] },
        },
      ],
    },
    include: {
      department: { select: { name: true } },
      items: {
        include: {
          category: { select: { name: true } },
          project: { select: { code: true, name: true } },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      },
    },
    orderBy: { code: "asc" },
  });
}

export type BudgetPlanRecord = Awaited<ReturnType<typeof fetchBudgetPlans>>[number];

export const summarizePlans = (plans: readonly BudgetPlanRecord[]) => ({
  planCount: plans.length,
  ...summarizeBudget(
    sumMoney(plans.map((plan) => plan.totalAmount)),
    plans.flatMap((plan) => plan.items),
  ),
});

export const budgetColumns: ReportColumn[] = [
  { key: "planCode", title: "รหัสแผน", type: "text", weight: 1.2 },
  { key: "planName", title: "แผนงบประมาณ", type: "text", weight: 2.2 },
  { key: "department", title: "หน่วยงาน", type: "text", weight: 1.5 },
  { key: "source", title: "แหล่งเงิน", type: "text", weight: 1.4 },
  { key: "category", title: "หมวดรายจ่าย", type: "text", weight: 1.3 },
  { key: "item", title: "รายการ", type: "text", weight: 2.2 },
  { key: "project", title: "โครงการ", type: "text", weight: 1.5 },
  { key: "allocated", title: "จัดสรร", type: "number", weight: 1.2 },
  { key: "spent", title: "เบิกจ่าย", type: "number", weight: 1.2 },
  { key: "remaining", title: "คงเหลือ", type: "number", weight: 1.2 },
];

export function budgetRows(plans: readonly BudgetPlanRecord[]): ReportRow[] {
  return plans.flatMap((plan) =>
    plan.items.map((item) => ({
      planCode: plan.code,
      planName: plan.name,
      department: plan.department.name,
      source:
        plan.fundingSource === "OTHER"
          ? plan.fundingSourceName
          : FUNDING_SOURCE_LABELS[plan.fundingSource],
      category: item.category.name,
      item: item.name,
      project: item.project ? `${item.project.code} ${item.project.name}` : null,
      allocated: money(item.allocatedAmount),
      spent: money(item.spentAmount),
      remaining: subtractMoney(item.allocatedAmount, item.spentAmount),
    })),
  );
}
