/** Acceptance criterion: budget balances are validated. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  createBudgetCategory,
  updateBudgetCategory,
} from "@/modules/project-budget/category-service";
import {
  allocateBudget,
  createBudgetItem,
  recordExpenditure,
  reduceAllocation,
  reverseExpenditure,
  transferBudget,
  updateBudgetItem,
} from "@/modules/project-budget/ledger-service";
import {
  createBudgetPlan,
  setBudgetPlanStatus,
  updateBudgetPlan,
} from "@/modules/project-budget/plan-service";
import {
  getBudgetPlanDetail,
  getBudgetReport,
  queryBudgetPlans,
} from "@/modules/project-budget/query-service";
import { budgetPlanListQuerySchema } from "@/modules/project-budget/schemas";
import { seedIdentityData } from "../helpers/seed";
import {
  as,
  createPhase6World,
  day,
  makeCustomUser,
  TODAY,
  type Phase6World,
} from "../helpers/phase6";
import { makeUser, resetDatabaseRows } from "../helpers/work";

let world: Phase6World;

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createPhase6World();
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const planInput = (over: Record<string, unknown> = {}) => ({
  code: "BG69_A",
  name: "งบดำเนินงาน งาน ก",
  fiscalYearId: world.fiscalYear,
  departmentId: world.departmentA,
  fundingSource: "GOVERNMENT" as const,
  totalAmount: "100000.00",
  ...over,
});

async function newPlan(over: Record<string, unknown> = {}, userId = world.admin) {
  return createBudgetPlan(planInput(over), ...(await as(userId)));
}

async function newItem(
  planId: string,
  initialAmount: string | undefined,
  over: Record<string, unknown> = {},
) {
  return createBudgetItem(
    planId,
    { categoryId: world.operating, name: "ค่าวัสดุ", initialAmount, ...over },
    ...(await as(world.admin)),
  );
}

async function activate(planId: string) {
  await setBudgetPlanStatus(planId, "ACTIVE", ...(await as(world.admin)));
}

/** Active plan of 100,000 with one item holding 40,000. */
async function activePlan() {
  const planId = await newPlan();
  const itemId = await newItem(planId, "40000.00");
  await activate(planId);
  return { planId, itemId };
}

async function spend(
  itemId: string,
  amount: string,
  over: Record<string, unknown> = {},
  userId = world.admin,
) {
  const [actor, context] = await as(userId);
  return recordExpenditure(
    itemId,
    {
      amount,
      transactionDate: day("2026-03-10"),
      documentNo: "บจ.001/2569",
      description: "จัดซื้อวัสดุ",
      ...over,
    },
    actor,
    context,
    TODAY,
  );
}

const balance = async (itemId: string) => {
  const item = await prisma.budgetItem.findUniqueOrThrow({ where: { id: itemId } });
  return [item.allocatedAmount.toFixed(2), item.spentAmount.toFixed(2)];
};

const reasonText = { description: "ปรับตามแผน" };

describe("budget planning and allocation", () => {
  it("records every allocation in the ledger", async () => {
    const planId = await newPlan();
    const itemId = await newItem(planId, "1000.50");
    await allocateBudget(itemId, { amount: "0.25", ...reasonText }, ...(await as(world.admin)));
    await reduceAllocation(itemId, { amount: "0.75", ...reasonText }, ...(await as(world.admin)));

    expect(await balance(itemId)).toEqual(["1000.00", "0.00"]);
    const ledger = await prisma.budgetTransaction.findMany({
      where: { itemId },
      orderBy: { id: "asc" },
    });
    expect(ledger.map((row) => [row.type, row.amount.toFixed(2), row.createdById])).toEqual([
      ["ALLOCATION", "1000.50", world.admin],
      ["ALLOCATION", "0.25", world.admin],
      ["REDUCTION", "0.75", world.admin],
    ]);
  });

  it("never allocates beyond the plan ceiling", async () => {
    const planId = await newPlan();
    const itemId = await newItem(planId, "99999.99");

    await expect(newItem(planId, "0.02", { name: "ค่าใช้สอย" })).rejects.toMatchObject({
      code: "EXCEEDS_CEILING",
    });
    // The rejected item is not left behind.
    expect(await prisma.budgetItem.count({ where: { planId } })).toBe(1);
    await expect(
      allocateBudget(itemId, { amount: "0.02", ...reasonText }, ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "EXCEEDS_CEILING" });
    await allocateBudget(itemId, { amount: "0.01", ...reasonText }, ...(await as(world.admin)));
    expect(await balance(itemId)).toEqual(["100000.00", "0.00"]);
  });

  it("cannot lower the ceiling below what is allocated", async () => {
    const planId = await newPlan();
    await newItem(planId, "60000.00");

    await expect(
      updateBudgetPlan(planId, planInput({ totalAmount: "59999.99" }), ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "CEILING_BELOW_ALLOCATED" });
    await updateBudgetPlan(
      planId,
      planInput({ totalAmount: "60000.00" }),
      ...(await as(world.admin)),
    );
  });

  it("requires a name for other funding sources and drops it for the rest", async () => {
    await expect(newPlan({ fundingSource: "OTHER" })).rejects.toMatchObject({
      code: "FUNDING_NAME_REQUIRED",
    });
    const id = await newPlan({ fundingSource: "REVENUE", fundingSourceName: "ไม่ควรเก็บ" });

    expect(
      (await prisma.budgetPlan.findUniqueOrThrow({ where: { id } })).fundingSourceName,
    ).toBeNull();
  });

  it("keeps plan codes unique", async () => {
    await newPlan();
    await expect(newPlan()).rejects.toMatchObject({ code: "DUPLICATE_BUDGET_PLAN_CODE" });
  });

  it("moves allocation between items of one plan", async () => {
    const planId = await newPlan({ totalAmount: "1000.00" });
    const from = await newItem(planId, "1000.00");
    const to = await newItem(planId, undefined, { name: "ครุภัณฑ์", categoryId: world.investment });

    // Works even when the plan is fully allocated.
    await transferBudget(
      { fromItemId: from, toItemId: to, amount: "400.00", ...reasonText },
      ...(await as(world.admin)),
    );

    expect(await balance(from)).toEqual(["600.00", "0.00"]);
    expect(await balance(to)).toEqual(["400.00", "0.00"]);
    const legs = await prisma.budgetTransaction.findMany({ where: { transferId: { not: null } } });
    expect(legs).toHaveLength(2);
    expect(new Set(legs.map((leg) => leg.transferId)).size).toBe(1);
  });

  it("refuses transfers across plans, to itself, or of spent money", async () => {
    const { planId, itemId } = await activePlan();
    const second = await newItem(planId, undefined, { name: "ค่าใช้สอย" });
    const otherPlan = await newPlan({ code: "BG69_X" });
    const foreign = await newItem(otherPlan, undefined);
    await spend(itemId, "30000.00");
    const attempt = async (fromItemId: string, toItemId: string, amount: string) =>
      transferBudget({ fromItemId, toItemId, amount, ...reasonText }, ...(await as(world.admin)));

    await expect(attempt(itemId, foreign, "1.00")).rejects.toMatchObject({
      code: "INVALID_TRANSFER",
    });
    await expect(attempt(itemId, itemId, "1.00")).rejects.toMatchObject({
      code: "INVALID_TRANSFER",
    });
    await expect(attempt(itemId, second, "10000.01")).rejects.toMatchObject({
      code: "EXCEEDS_UNSPENT",
    });
    expect(await balance(itemId)).toEqual(["40000.00", "30000.00"]);
    expect(await balance(second)).toEqual(["0.00", "0.00"]);
  });
});

describe("budget expenditure", () => {
  it("spends exactly up to the available balance", async () => {
    const { itemId } = await activePlan();
    await spend(itemId, "39999.99");

    await expect(spend(itemId, "0.02")).rejects.toMatchObject({
      code: "INSUFFICIENT_BUDGET",
      message: expect.stringContaining("0.01"),
    });
    await spend(itemId, "0.01");
    expect(await balance(itemId)).toEqual(["40000.00", "40000.00"]);
  });

  it("never overspends when requests race", async () => {
    const { itemId } = await activePlan();

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => spend(itemId, "15000.00")),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toMatchObject({ code: "INSUFFICIENT_BUDGET" });
      }
    }
    expect(await balance(itemId)).toEqual(["40000.00", "30000.00"]);
  });

  it("never over-allocates when requests race", async () => {
    const planId = await newPlan({ totalAmount: "100.00" });
    const first = await newItem(planId, undefined);
    const second = await newItem(planId, undefined, { name: "ค่าใช้สอย" });
    const session = await as(world.admin);

    const results = await Promise.allSettled(
      [first, second, first, second].map((id) =>
        allocateBudget(id, { amount: "60.00", ...reasonText }, ...session),
      ),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  it("spends only from an active plan", async () => {
    const planId = await newPlan();
    const itemId = await newItem(planId, "100.00");

    await expect(spend(itemId, "1.00")).rejects.toMatchObject({ code: "PLAN_NOT_ACTIVE" });
    await activate(planId);
    await spend(itemId, "1.00");
    await setBudgetPlanStatus(planId, "CLOSED", ...(await as(world.admin)));
    await expect(spend(itemId, "1.00")).rejects.toMatchObject({ code: "PLAN_NOT_ACTIVE" });
    await expect(
      allocateBudget(itemId, { amount: "1.00", ...reasonText }, ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "PLAN_LOCKED" });
    await expect(
      updateBudgetPlan(planId, planInput(), ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "PLAN_LOCKED" });
  });

  it.each([
    ["2025-09-30", "DATE_OUTSIDE_FISCAL_YEAR"],
    ["2026-03-16", "DATE_IN_FUTURE"],
  ])("rejects an expenditure dated %s", async (value, code) => {
    const { itemId } = await activePlan();

    await expect(spend(itemId, "1.00", { transactionDate: day(value) })).rejects.toMatchObject({
      code,
    });
  });

  it("changes nothing once the fiscal year is closed", async () => {
    const { planId, itemId } = await activePlan();
    await prisma.fiscalYear.update({
      where: { id: world.fiscalYear },
      data: { isClosed: true, isCurrent: false },
    });

    await expect(spend(itemId, "1.00")).rejects.toMatchObject({ code: "FISCAL_YEAR_CLOSED" });
    await expect(
      allocateBudget(itemId, { amount: "1.00", ...reasonText }, ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "FISCAL_YEAR_CLOSED" });
    await expect(
      setBudgetPlanStatus(planId, "CLOSED", ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "FISCAL_YEAR_CLOSED" });
    await expect(newPlan({ code: "BG69_NEW" })).rejects.toMatchObject({
      code: "FISCAL_YEAR_CLOSED",
    });
  });

  it("corrects a mistake with a single full reversal", async () => {
    const { itemId } = await activePlan();
    const id = await spend(itemId, "250.00");
    const session = await as(world.admin);

    await reverseExpenditure(id, { reason: "บันทึกผิดรายการ" }, ...session);

    expect(await balance(itemId)).toEqual(["40000.00", "0.00"]);
    await expect(reverseExpenditure(id, { reason: "ซ้ำ" }, ...session)).rejects.toMatchObject({
      code: "ALREADY_REVERSED",
    });
    // The original entry is still there.
    expect(await prisma.budgetTransaction.count({ where: { itemId } })).toBe(3);
  });

  it("only reverses expenditure entries", async () => {
    const { itemId } = await activePlan();
    const allocation = await prisma.budgetTransaction.findFirstOrThrow({ where: { itemId } });

    await expect(
      reverseExpenditure(allocation.id, { reason: "ไม่ได้" }, ...(await as(world.admin))),
    ).rejects.toMatchObject({ code: "NOT_AN_EXPENDITURE" });
  });

  it("blocks new spending on a cancelled project", async () => {
    const planId = await newPlan();
    const itemId = await newItem(planId, "100.00", { projectId: world.project });
    await activate(planId);
    await prisma.project.update({ where: { id: world.project }, data: { status: "CANCELLED" } });

    await expect(spend(itemId, "1.00")).rejects.toMatchObject({ code: "PROJECT_CANCELLED" });
  });
});

describe("budget lifecycle and history", () => {
  it("cannot cancel a plan that has spent money", async () => {
    const { planId, itemId } = await activePlan();
    const id = await spend(itemId, "10.00");
    const session = await as(world.admin);

    await expect(setBudgetPlanStatus(planId, "CANCELLED", ...session)).rejects.toMatchObject({
      code: "PLAN_HAS_SPENDING",
    });
    await reverseExpenditure(id, { reason: "ยกเลิกการจัดซื้อ" }, ...session);
    await setBudgetPlanStatus(planId, "CANCELLED", ...session);
    await expect(setBudgetPlanStatus(planId, "ACTIVE", ...session)).rejects.toMatchObject({
      code: "INVALID_STATUS_CHANGE",
    });
  });

  it("fixes the classification of an item that has expenditure", async () => {
    const { itemId } = await activePlan();
    const session = await as(world.admin);
    const edit = { categoryId: world.operating, name: "ค่าวัสดุสำนักงาน" };

    await updateBudgetItem(itemId, { ...edit, categoryId: world.investment }, ...session);
    await updateBudgetItem(itemId, edit, ...session);
    await spend(itemId, "1.00");

    await expect(
      updateBudgetItem(itemId, { ...edit, categoryId: world.investment }, ...session),
    ).rejects.toMatchObject({ code: "ITEM_HAS_SPENDING" });
    await expect(
      updateBudgetItem(itemId, { ...edit, projectId: world.project }, ...session),
    ).rejects.toMatchObject({ code: "ITEM_HAS_SPENDING" });
    await updateBudgetItem(itemId, { ...edit, name: "ชื่อใหม่" }, ...session);
  });

  it("fixes the year and unit of a plan that has ledger entries", async () => {
    const { planId } = await activePlan();

    await expect(
      updateBudgetPlan(
        planId,
        planInput({ departmentId: world.departmentB }),
        ...(await as(world.admin)),
      ),
    ).rejects.toMatchObject({ code: "PLAN_HAS_LEDGER" });
  });

  it("audits plan changes and money movements", async () => {
    const { planId, itemId } = await activePlan();
    await spend(itemId, "5.00");

    const actions = await prisma.auditLog.findMany({
      where: { entityType: "budget_plan", entityId: planId },
      orderBy: { createdAt: "asc" },
    });
    expect(actions.map((row) => row.action)).toEqual([
      "budget.plan.created",
      "budget.item.created",
      "budget.plan.status_changed",
      "budget.expenditure.recorded",
    ]);
  });
});

describe("budget references and authority", () => {
  it("only funds projects of the plan's own unit", async () => {
    const planId = await newPlan();

    await expect(newItem(planId, undefined, { projectId: world.projectB })).rejects.toMatchObject({
      code: "PROJECT_NOT_ALLOWED",
    });
    await newItem(planId, undefined, { projectId: world.project });
  });

  it("does not offer retired categories to new items", async () => {
    const planId = await newPlan();
    await prisma.budgetCategory.update({
      where: { id: world.operating },
      data: { isActive: false },
    });

    await expect(newItem(planId, undefined)).rejects.toMatchObject({ code: "CATEGORY_INACTIVE" });
  });

  it("reserves categories for organisation-wide administrators", async () => {
    const input = { code: "SUBSIDY", name: "งบเงินอุดหนุน", sortOrder: 4, isActive: true };

    await expect(
      createBudgetCategory(input, ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const id = await createBudgetCategory(input, ...(await as(world.admin)));
    await updateBudgetCategory(id, { ...input, name: "อุดหนุน" }, ...(await as(world.admin)));
    await expect(createBudgetCategory(input, ...(await as(world.admin)))).rejects.toMatchObject({
      code: "DUPLICATE_BUDGET_CATEGORY_CODE",
    });
  });

  it("confines a department head to their own units", async () => {
    await newPlan({}, world.head.userId);
    await expect(
      newPlan({ code: "BG69_B", departmentId: world.departmentB }, world.head.userId),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });

    const foreign = await newPlan({ code: "BG69_B", departmentId: world.departmentB });
    const [, context] = await as(world.head.userId);
    await expect(getBudgetPlanDetail(foreign, context)).rejects.toMatchObject({
      code: "BUDGET_PLAN_NOT_FOUND",
    });
    await expect(newItemAs(foreign, world.head.userId)).rejects.toMatchObject({
      code: "BUDGET_PLAN_NOT_FOUND",
    });
    const list = await queryBudgetPlans(context, budgetPlanListQuerySchema.parse({}));
    expect(list.rows.map((row) => row.code)).toEqual(["BG69_A"]);
  });

  async function newItemAs(planId: string, userId: string) {
    return createBudgetItem(
      planId,
      { categoryId: world.operating, name: "แทรก" },
      ...(await as(userId)),
    );
  }

  it.each(["staff", "leader", "auditor"] as const)("lets %s change nothing", async (who) => {
    const { itemId } = await activePlan();

    await expect(spend(itemId, "1.00", {}, world[who].userId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(newPlan({ code: "BG69_Z" }, world[who].userId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("budget authority across roles", () => {
  it("never widens write authority with a broader read role", async () => {
    const foreign = await newPlan({ code: "BG69_B", departmentId: world.departmentB });
    const itemId = await newItem(foreign, "100.00");
    await activate(foreign);
    // Sees every unit as auditor, manages only department A as its head.
    const both = await makeUser(
      [
        ["AUDITOR", "ALL"],
        ["DEPARTMENT_HEAD", "DEPARTMENT"],
      ],
      { departmentId: world.departmentA },
    );
    const session = await as(both.userId);

    expect((await getBudgetPlanDetail(foreign, session[1])).canSpend).toBe(false);
    await expect(spend(itemId, "1.00", {}, both.userId)).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await expect(
      allocateBudget(itemId, { amount: "1.00", ...reasonText }, ...session),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
    await expect(setBudgetPlanStatus(foreign, "CLOSED", ...session)).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    expect(await balance(itemId)).toEqual(["100.00", "0.00"]);
  });

  it("does not let someone who only records spending reverse it", async () => {
    const { itemId } = await activePlan();
    const clerk = await makeCustomUser(
      "TEST_BUDGET_CLERK",
      ["budget.plans.read", "budget.expenditures.record"],
      "ALL",
      world.departmentA,
    );
    const id = await spend(itemId, "10.00", {}, clerk.userId);

    await expect(
      reverseExpenditure(id, { reason: "ขอยกเลิก" }, ...(await as(clerk.userId))),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await balance(itemId)).toEqual(["40000.00", "10.00"]);
    await prisma.role.delete({ where: { code: "TEST_BUDGET_CLERK" } });
  });

  it("needs organisation-wide scope, not just the permission, for categories", async () => {
    const local = await makeCustomUser(
      "TEST_CATEGORY_LOCAL",
      ["budget.categories.manage"],
      "DEPARTMENT",
      world.departmentA,
    );
    const input = { code: "LOCAL", name: "หมวดของหน่วย", sortOrder: 9, isActive: true };
    const session = await as(local.userId);

    await expect(createBudgetCategory(input, ...session)).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await expect(updateBudgetCategory(world.operating, input, ...session)).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await prisma.role.delete({ where: { code: "TEST_CATEGORY_LOCAL" } });
  });
});

describe("budget lists and reports", () => {
  it("filters, sorts and pages plans on the server", async () => {
    for (const n of [1, 2, 3, 4, 5, 6]) {
      await newPlan({
        code: `PLAN_${n}`,
        fundingSource: n % 2 === 0 ? "REVENUE" : "GOVERNMENT",
        totalAmount: `${n * 100}.00`,
      });
    }
    const [, context] = await as(world.admin);
    const query = (over: Record<string, string>) =>
      queryBudgetPlans(context, budgetPlanListQuerySchema.parse(over));

    const page = await query({ sort: "totalAmount", order: "desc", pageSize: "5", page: "2" });
    expect(page).toMatchObject({ total: 6, totalPages: 2 });
    expect(page.rows.map((row) => row.code)).toEqual(["PLAN_1"]);
    expect((await query({ fundingSource: "REVENUE" })).total).toBe(3);
    expect((await query({ q: "plan_3" })).total).toBe(1);
    expect((await query({ status: "ACTIVE" })).total).toBe(0);
  });

  it("reports a fiscal year from approved plans only, matching the ledger", async () => {
    const { itemId } = await activePlan();
    await spend(itemId, "1234.56");
    const revenue = await newPlan({
      code: "BG69_R",
      fundingSource: "REVENUE",
      departmentId: world.departmentB,
      totalAmount: "500.00",
    });
    await newItem(revenue, "300.00", { projectId: world.projectB, categoryId: world.investment });
    await activate(revenue);
    const draft = await newPlan({ code: "BG69_DRAFT" });
    await newItem(draft, "999.00");

    const [, context] = await as(world.admin);
    const report = await getBudgetReport(world.fiscalYear, context);

    expect(report.totals).toEqual({
      total: "100500.00",
      allocated: "40300.00",
      unallocated: "60200.00",
      spent: "1234.56",
      remaining: "39065.44",
      spentPercent: 1,
    });
    expect(report.bySource.map((row) => [row.fundingSource, row.total, row.spent])).toEqual([
      ["GOVERNMENT", "100000.00", "1234.56"],
      ["REVENUE", "500.00", "0.00"],
    ]);
    expect(report.byCategory.map((row) => [row.name, row.allocated, row.spent])).toEqual([
      ["งบดำเนินงาน", "40000.00", "1234.56"],
      ["งบลงทุน", "300.00", "0.00"],
    ]);
    expect(report.byProject.map((row) => [row.code, row.allocated])).toEqual([["PRJ_B", "300.00"]]);

    // A department head's report covers only their units.
    const [, head] = await as(world.head.userId);
    expect((await getBudgetReport(world.fiscalYear, head)).totals.total).toBe("100000.00");
  });
});
