"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formBoolean, formString } from "@/modules/identity/actions/action-helpers";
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
  allocationSchema,
  budgetCategorySchema,
  budgetItemSchema,
  budgetPlanSchema,
  budgetPlanStatusSchema,
  expenditureSchema,
  newBudgetItemSchema,
  reversalSchema,
  transferSchema,
} from "@/modules/project-budget/schemas";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";
import { invalid } from "@/modules/work-management/errors";

const MANAGE = "budget.plans.manage";
const SPEND = "budget.expenditures.record";

const PLAN_KEYS = [
  "code",
  "name",
  "fiscalYearId",
  "departmentId",
  "fundingSource",
  "fundingSourceName",
  "totalAmount",
  "note",
] as const;
const ITEM_KEYS = ["categoryId", "projectId", "name"] as const;

/** A change that stays on the plan page. */
function onPlan(
  formData: FormData,
  permission: typeof MANAGE | typeof SPEND,
  success: string,
  failure: string,
  run: (request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  const planId = formString(formData, "planId");

  return performAction(
    {
      success,
      failure,
      paths: () => [`/budget/plans/${planId}`, "/budget/plans", "/budget/reports"],
    },
    async () => run(await workRequest(permission)),
  );
}

export async function createBudgetPlanAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return createAndOpen(
    "ไม่สามารถสร้างแผนงบประมาณได้",
    { list: "/budget/plans", detail: (id) => `/budget/plans/${id}?created=1` },
    async () => {
      const { actor, context } = await workRequest(MANAGE);
      const input = parseInput(budgetPlanSchema, formFields(formData, PLAN_KEYS));
      return createBudgetPlan(input, actor, context);
    },
  );
}

export async function updateBudgetPlanAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onPlan(
    formData,
    MANAGE,
    "บันทึกแผนงบประมาณแล้ว",
    "ไม่สามารถแก้ไขแผนได้",
    ({ actor, context }) => {
      const planId = requireId(formData, "planId");
      const input = parseInput(budgetPlanSchema, formFields(formData, PLAN_KEYS));
      return updateBudgetPlan(planId, input, actor, context);
    },
  );
}

export async function setBudgetPlanStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onPlan(
    formData,
    MANAGE,
    "เปลี่ยนสถานะแผนแล้ว",
    "ไม่สามารถเปลี่ยนสถานะได้",
    ({ actor, context }) => {
      const planId = requireId(formData, "planId");
      const status = parseInput(budgetPlanStatusSchema, formString(formData, "status"));
      return setBudgetPlanStatus(planId, status, actor, context);
    },
  );
}

export async function createBudgetItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onPlan(
    formData,
    MANAGE,
    "เพิ่มรายการงบประมาณแล้ว",
    "ไม่สามารถเพิ่มรายการได้",
    ({ actor, context }) => {
      const planId = requireId(formData, "planId");
      const input = parseInput(
        newBudgetItemSchema,
        formFields(formData, [...ITEM_KEYS, "initialAmount"]),
      );
      return createBudgetItem(planId, input, actor, context);
    },
  );
}

export async function updateBudgetItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onPlan(formData, MANAGE, "บันทึกรายการแล้ว", "ไม่สามารถแก้ไขรายการได้", ({ actor, context }) => {
    const itemId = requireId(formData, "itemId");
    const input = parseInput(budgetItemSchema, formFields(formData, ITEM_KEYS));
    return updateBudgetItem(itemId, input, actor, context);
  });
}

export async function adjustAllocationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onPlan(
    formData,
    MANAGE,
    "ปรับการจัดสรรแล้ว",
    "ไม่สามารถปรับการจัดสรรได้",
    ({ actor, context }) => {
      const itemId = requireId(formData, "itemId");
      const input = parseInput(allocationSchema, formFields(formData, ["amount", "description"]));
      const direction = formString(formData, "direction");
      if (direction !== "ALLOCATION" && direction !== "REDUCTION") {
        throw invalid("INVALID_DIRECTION", "กรุณาเลือกว่าจะเพิ่มหรือลดการจัดสรร");
      }
      const adjust = direction === "ALLOCATION" ? allocateBudget : reduceAllocation;
      return adjust(itemId, input, actor, context);
    },
  );
}

export async function transferBudgetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onPlan(
    formData,
    MANAGE,
    "โอนงบประมาณแล้ว",
    "ไม่สามารถโอนงบประมาณได้",
    ({ actor, context }) => {
      const input = parseInput(
        transferSchema,
        formFields(formData, ["fromItemId", "toItemId", "amount", "description"]),
      );
      return transferBudget(input, actor, context);
    },
  );
}

export async function recordExpenditureAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onPlan(
    formData,
    SPEND,
    "บันทึกการเบิกจ่ายแล้ว",
    "ไม่สามารถบันทึกการเบิกจ่ายได้",
    ({ actor, context }) => {
      const itemId = requireId(formData, "itemId");
      const input = parseInput(
        expenditureSchema,
        formFields(formData, ["amount", "transactionDate", "documentNo", "description"]),
      );
      return recordExpenditure(itemId, input, actor, context);
    },
  );
}

export async function reverseExpenditureAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onPlan(
    formData,
    MANAGE,
    "ยกเลิกการเบิกจ่ายแล้ว",
    "ไม่สามารถยกเลิกการเบิกจ่ายได้",
    ({ actor, context }) => {
      const transactionId = requireId(formData, "transactionId");
      const input = parseInput(reversalSchema, formFields(formData, ["reason"]));
      return reverseExpenditure(transactionId, input, actor, context);
    },
  );
}

export async function saveBudgetCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    {
      success: "บันทึกหมวดรายจ่ายแล้ว",
      failure: "ไม่สามารถบันทึกหมวดรายจ่ายได้",
      paths: () => ["/budget/categories"],
    },
    async () => {
      const { actor, context } = await workRequest("budget.categories.manage");
      const input = parseInput(budgetCategorySchema, {
        ...formFields(formData, ["code", "name", "sortOrder"]),
        isActive: formBoolean(formData, "isActive"),
      });
      if (!formString(formData, "categoryId")) {
        return createBudgetCategory(input, actor, context);
      }
      return updateBudgetCategory(requireId(formData, "categoryId"), input, actor, context);
    },
  );
}
