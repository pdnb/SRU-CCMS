import { describe, expect, it } from "vitest";
import {
  BUDGET_PLAN_TRANSITIONS,
  budgetBlockReason,
  planCapabilities,
  summarizeBudget,
  transactionDateProblem,
} from "@/modules/project-budget/rules";
import { positiveMoney } from "@/modules/project-budget/schemas";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

/** Plan of 100,000: 60,000 allocated in total; this item holds 40,000 and spent 15,000. */
const figures = {
  planTotal: "100000.00",
  planAllocated: "60000.00",
  itemAllocated: "40000.00",
  itemSpent: "15000.00",
};

describe("budget balance validation", () => {
  it.each([
    ["EXPENDITURE", "25000.00", null],
    ["EXPENDITURE", "25000.01", "EXCEEDS_AVAILABLE"],
    ["REDUCTION", "25000.00", null],
    ["REDUCTION", "25000.01", "EXCEEDS_UNSPENT"],
    ["TRANSFER_OUT", "25000.01", "EXCEEDS_UNSPENT"],
    ["ALLOCATION", "40000.00", null],
    ["ALLOCATION", "40000.01", "EXCEEDS_CEILING"],
    ["TRANSFER_IN", "40000.01", "EXCEEDS_CEILING"],
    ["REVERSAL", "15000.00", null],
    ["REVERSAL", "15000.01", "EXCEEDS_SPENT"],
  ] as const)("%s of %s → %s", (type, amount, expected) => {
    expect(budgetBlockReason(type, amount, figures)).toBe(expected);
  });

  it("is exact where binary floating point would not be", () => {
    const cents = {
      planTotal: "0.30",
      planAllocated: "0.10",
      itemAllocated: "0.10",
      itemSpent: "0.00",
    };

    // 0.1 + 0.2 > 0.3 in floating point.
    expect(budgetBlockReason("ALLOCATION", "0.20", cents)).toBeNull();
  });

  it("summarises allocation and spending", () => {
    expect(
      summarizeBudget("1000.00", [
        { allocatedAmount: "600.00", spentAmount: "150.00" },
        { allocatedAmount: "100.10", spentAmount: "0.05" },
      ]),
    ).toEqual({
      total: "1000.00",
      allocated: "700.10",
      unallocated: "299.90",
      spent: "150.05",
      remaining: "550.05",
      spentPercent: 15,
    });
  });

  it("does not divide by zero on an empty plan", () => {
    expect(summarizeBudget("0.00", []).spentPercent).toBe(0);
  });
});

describe("budget plan lifecycle", () => {
  it("allows only the documented transitions", () => {
    expect(BUDGET_PLAN_TRANSITIONS).toEqual({
      DRAFT: ["ACTIVE", "CANCELLED"],
      ACTIVE: ["CLOSED", "CANCELLED"],
      CLOSED: ["ACTIVE"],
      CANCELLED: [],
    });
  });

  it.each([
    ["DRAFT", true, false],
    ["ACTIVE", true, true],
    ["CLOSED", false, false],
    ["CANCELLED", false, false],
  ] as const)("%s: allocatable %s, spendable %s", (status, allocatable, spendable) => {
    expect(planCapabilities(status)).toEqual({ allocatable, spendable });
  });
});

describe("transaction dates", () => {
  const year = { startDate: day("2025-10-01"), endDate: day("2026-09-30") };
  const today = day("2026-03-15");

  it.each([
    ["2025-10-01", null],
    ["2026-03-15", null],
    ["2025-09-30", "OUTSIDE_FISCAL_YEAR"],
    ["2026-10-01", "OUTSIDE_FISCAL_YEAR"],
    ["2026-03-16", "IN_FUTURE"],
  ] as const)("%s → %s", (value, expected) => {
    expect(transactionDateProblem(day(value), year, today)).toBe(expected);
  });
});

describe("money input", () => {
  it.each([
    ["1,250.5", "1250.5"],
    ["0.01", "0.01"],
    ["999999999999.99", "999999999999.99"],
  ])("accepts %s", (input, expected) => {
    expect(positiveMoney.parse(input)).toBe(expected);
  });

  it.each(["", "0", "0.00", "-1", "1.001", "1e5", "NaN", "1000000000000"])(
    "rejects %j",
    (input) => {
      expect(positiveMoney.safeParse(input).success).toBe(false);
    },
  );
});
