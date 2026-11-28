/** Pure budget rules (ADR-0008). Money is always exact decimal arithmetic. */
import { Prisma } from "@/generated/prisma/client";
import type { BudgetPlanStatus, BudgetTransactionType } from "@/generated/prisma/enums";

export const BUDGET_PLAN_TRANSITIONS: Readonly<
  Record<BudgetPlanStatus, readonly BudgetPlanStatus[]>
> = {
  DRAFT: ["ACTIVE", "CANCELLED"],
  ACTIVE: ["CLOSED", "CANCELLED"],
  CLOSED: ["ACTIVE"],
  CANCELLED: [],
};

/** Plans whose figures count as the approved budget. */
export const APPROVED_PLAN_STATUSES: readonly BudgetPlanStatus[] = ["ACTIVE", "CLOSED"];

export function planCapabilities(status: BudgetPlanStatus) {
  return {
    /** Plan details, items, allocation, reduction and transfers. */
    allocatable: status === "DRAFT" || status === "ACTIVE",
    /** Expenditure and reversal. */
    spendable: status === "ACTIVE",
  };
}

type Amount = string | Prisma.Decimal;

const decimal = (value: Amount) => new Prisma.Decimal(value);

export const money = (value: Amount): string => decimal(value).toFixed(2);

export const sumMoney = (values: Iterable<Amount>): string => {
  let total = new Prisma.Decimal(0);
  for (const value of values) total = total.plus(value);
  return total.toFixed(2);
};

export const subtractMoney = (left: Amount, right: Amount): string =>
  decimal(left).minus(right).toFixed(2);

export interface BalanceFigures {
  planTotal: Amount;
  /** Sum of the allocations of every item in the plan. */
  planAllocated: Amount;
  itemAllocated: Amount;
  itemSpent: Amount;
}

export type BudgetBlockReason =
  "EXCEEDS_AVAILABLE" | "EXCEEDS_UNSPENT" | "EXCEEDS_CEILING" | "EXCEEDS_SPENT";

/** The amount still open to a movement of this type. */
export function budgetHeadroom(type: BudgetTransactionType, figures: BalanceFigures): string {
  switch (type) {
    case "ALLOCATION":
    case "TRANSFER_IN":
      return subtractMoney(figures.planTotal, figures.planAllocated);
    case "REVERSAL":
      return money(figures.itemSpent);
    default:
      return subtractMoney(figures.itemAllocated, figures.itemSpent);
  }
}

const REASONS: Readonly<Record<BudgetTransactionType, BudgetBlockReason>> = {
  ALLOCATION: "EXCEEDS_CEILING",
  TRANSFER_IN: "EXCEEDS_CEILING",
  REDUCTION: "EXCEEDS_UNSPENT",
  TRANSFER_OUT: "EXCEEDS_UNSPENT",
  EXPENDITURE: "EXCEEDS_AVAILABLE",
  REVERSAL: "EXCEEDS_SPENT",
};

/** `null` means the movement keeps `0 ≤ spent ≤ allocated` and the ceiling. */
export function budgetBlockReason(
  type: BudgetTransactionType,
  amount: Amount,
  figures: BalanceFigures,
): BudgetBlockReason | null {
  return decimal(amount).greaterThan(budgetHeadroom(type, figures)) ? REASONS[type] : null;
}

export interface ItemAmounts {
  allocatedAmount: Amount;
  spentAmount: Amount;
}

export interface BudgetSummary {
  total: string;
  allocated: string;
  unallocated: string;
  spent: string;
  /** Allocated but not yet spent. */
  remaining: string;
  /** Spent as a share of the total, rounded down so 100% means used up. */
  spentPercent: number;
}

export function summarizeBudget(total: Amount, items: readonly ItemAmounts[]): BudgetSummary {
  const allocated = sumMoney(items.map((item) => item.allocatedAmount));
  const spent = sumMoney(items.map((item) => item.spentAmount));

  return {
    total: money(total),
    allocated,
    unallocated: subtractMoney(total, allocated),
    spent,
    remaining: subtractMoney(allocated, spent),
    spentPercent: decimal(total).isZero()
      ? 0
      : decimal(spent).times(100).dividedToIntegerBy(total).toNumber(),
  };
}

export type TransactionDateProblem = "OUTSIDE_FISCAL_YEAR" | "IN_FUTURE";

/** All arguments are date-only values at UTC midnight. */
export function transactionDateProblem(
  date: Date,
  fiscalYear: { startDate: Date; endDate: Date },
  today: Date,
): TransactionDateProblem | null {
  if (date < fiscalYear.startDate || date > fiscalYear.endDate) return "OUTSIDE_FISCAL_YEAR";
  return date > today ? "IN_FUTURE" : null;
}
