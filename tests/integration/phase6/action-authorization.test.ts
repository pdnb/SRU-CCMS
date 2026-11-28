/**
 * Server Actions are public HTTP endpoints. Only the Next.js request context
 * and the Auth.js cookie lookup are replaced; everything else is real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { getFiscalYear } from "@/lib/datetime/fiscal-year";
import { prisma } from "@/lib/db/prisma";
import type { ActionState } from "@/modules/identity/action-state";
import * as configActions from "@/modules/personnel-workload/actions/config-actions";
import * as recordActions from "@/modules/personnel-workload/actions/record-actions";
import * as budgetActions from "@/modules/project-budget/actions/budget-actions";
import * as planningActions from "@/modules/project-budget/actions/project-planning-actions";
import { fiscalYearRange } from "@/modules/system/fiscal-year";
import { seedIdentityData } from "../helpers/seed";
import { createPhase6World, type Phase6World } from "../helpers/phase6";
import { resetDatabaseRows } from "../helpers/work";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));
const navigation = vi.hoisted(() => ({ redirected: "" }));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    navigation.redirected = url;
    throw new Error("NEXT_REDIRECT");
  },
}));

type Action = (previous: ActionState, formData: FormData) => Promise<ActionState>;

const mutations = Object.entries({
  ...budgetActions,
  ...planningActions,
  ...recordActions,
  ...configActions,
}) as Array<[string, Action]>;

const run = (action: Action, fields: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.append(key, value);
  return action({ status: "idle" }, formData);
};

const ok = async (action: Action, fields: Record<string, string>) => {
  const state = await run(action, fields);
  expect(state).toMatchObject({ status: "success" });
};

/** For actions that finish with `redirect`; returns the new record id. */
const created = async (action: Action, fields: Record<string, string>) => {
  navigation.redirected = "";
  const outcome = await run(action, fields).catch((error: Error) => error.message);
  expect(outcome).toBe("NEXT_REDIRECT");
  return /\/([0-9a-f-]{36})/.exec(navigation.redirected)![1]!;
};

const signIn = (userId: string) => {
  session.current = { user: { id: userId, sessionVersion: 0 } };
};

// Actions use the real date, so the fiscal year must contain today.
const today = todayInBangkok().toISOString().slice(0, 10);
const yearBe = getFiscalYear().beYear;

describe("Phase 6 Server Actions (PostgreSQL)", () => {
  let world: Phase6World;

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    session.current = null;
    world = await createPhase6World({
      fiscalYear: { year: yearBe, ...fiscalYearRange(yearBe) },
    });
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("covers every mutation of Phase 6", () => {
    expect(mutations.length).toBe(26);
  });

  it.each(mutations)("%s rejects an anonymous caller", async (_name, action) => {
    await expect(run(action)).resolves.toEqual({ status: "error", message: "กรุณาเข้าสู่ระบบ" });
  });

  it.each(mutations)("%s rejects a read-only role", async (_name, action) => {
    signIn(world.auditor.userId);

    await expect(run(action)).resolves.toEqual({
      status: "error",
      message: "คุณไม่มีสิทธิ์ดำเนินการนี้",
    });
  });

  const planFields = () => ({
    code: "BG_ACT",
    name: "งบทดสอบ",
    fiscalYearId: world.fiscalYear,
    departmentId: world.departmentA,
    fundingSource: "GOVERNMENT",
    totalAmount: "100,000.00",
  });

  it("runs a budget from plan to reversal and validates the balance", async () => {
    signIn(world.head.userId);
    const planId = await created(budgetActions.createBudgetPlanAction, planFields());
    await ok(budgetActions.createBudgetItemAction, {
      planId,
      categoryId: world.operating,
      projectId: world.project,
      name: "ค่าวัสดุ",
      initialAmount: "50,000",
    });
    await ok(budgetActions.createBudgetItemAction, {
      planId,
      categoryId: world.investment,
      name: "ครุภัณฑ์",
    });
    const [first, second] = await Promise.all(
      ["ค่าวัสดุ", "ครุภัณฑ์"].map((name) =>
        prisma.budgetItem.findFirstOrThrow({ where: { planId, name } }),
      ),
    );
    const itemId = first!.id;
    await ok(budgetActions.updateBudgetPlanAction, { planId, ...planFields(), note: "แก้ไข" });
    await ok(budgetActions.updateBudgetItemAction, {
      planId,
      itemId,
      categoryId: world.operating,
      projectId: world.project,
      name: "ค่าวัสดุสำนักงาน",
    });
    await ok(budgetActions.adjustAllocationAction, {
      planId,
      itemId,
      direction: "ALLOCATION",
      amount: "1000",
      description: "เพิ่มงบ",
    });
    await ok(budgetActions.adjustAllocationAction, {
      planId,
      itemId,
      direction: "REDUCTION",
      amount: "500",
      description: "ปรับลด",
    });
    await ok(budgetActions.transferBudgetAction, {
      planId,
      fromItemId: itemId,
      toItemId: second!.id,
      amount: "10000",
      description: "โอนหมวด",
    });
    await ok(budgetActions.setBudgetPlanStatusAction, { planId, status: "ACTIVE" });

    const spendFields = {
      planId,
      itemId,
      transactionDate: today,
      documentNo: "บจ.9",
      description: "จัดซื้อ",
    };
    await expect(
      run(budgetActions.recordExpenditureAction, { ...spendFields, amount: "40500.01" }),
    ).resolves.toEqual({
      status: "error",
      message: "งบคงเหลือไม่พอ เบิกได้อีก 40500.00 บาท",
    });
    await ok(budgetActions.recordExpenditureAction, { ...spendFields, amount: "40,500.00" });
    const expense = await prisma.budgetTransaction.findFirstOrThrow({
      where: { itemId, type: "EXPENDITURE" },
    });
    await ok(budgetActions.reverseExpenditureAction, {
      planId,
      transactionId: expense.id,
      reason: "เอกสารผิด",
    });

    const item = await prisma.budgetItem.findUniqueOrThrow({ where: { id: itemId } });
    expect([item.allocatedAmount.toFixed(2), item.spentAmount.toFixed(2)]).toEqual([
      "40500.00",
      "0.00",
    ]);
  });

  it("explains invalid input instead of failing", async () => {
    signIn(world.head.userId);

    await expect(
      run(budgetActions.createBudgetPlanAction, { ...planFields(), totalAmount: "-5" }),
    ).resolves.toEqual({
      status: "error",
      message: "จำนวนเงินต้องเป็นตัวเลข มีทศนิยมไม่เกิน 2 ตำแหน่ง",
    });
    expect(await prisma.budgetPlan.count()).toBe(0);
  });

  it("maintains budget categories", async () => {
    signIn(world.admin);
    const fields = { code: "SUBSIDY", name: "งบเงินอุดหนุน", sortOrder: "4", isActive: "on" };
    await ok(budgetActions.saveBudgetCategoryAction, fields);
    const category = await prisma.budgetCategory.findUniqueOrThrow({ where: { code: "SUBSIDY" } });
    await ok(budgetActions.saveBudgetCategoryAction, {
      categoryId: category.id,
      code: "SUBSIDY",
      name: "อุดหนุน",
      sortOrder: "4",
    });

    expect(
      await prisma.budgetCategory.findUniqueOrThrow({ where: { id: category.id } }),
    ).toMatchObject({ name: "อุดหนุน", isActive: false });
  });

  it("plans a project and records its result", async () => {
    signIn(world.head.userId);
    const projectId = world.project;
    await ok(planningActions.setProjectObjectiveAction, { projectId, objective: "เป้าหมาย" });
    await ok(planningActions.addMilestoneAction, {
      projectId,
      name: "สำรวจ",
      dueDate: today,
    });
    const milestone = await prisma.projectMilestone.findFirstOrThrow({ where: { projectId } });
    await ok(planningActions.updateMilestoneAction, {
      projectId,
      milestoneId: milestone.id,
      name: "สำรวจ",
      dueDate: today,
      completedOn: today,
    });
    await ok(planningActions.saveProjectResultAction, { projectId, summary: "สำเร็จ" });
    await ok(planningActions.removeMilestoneAction, { projectId, milestoneId: milestone.id });

    expect(await prisma.projectResult.findUnique({ where: { projectId } })).toMatchObject({
      summary: "สำเร็จ",
    });
  });

  it("lets personnel submit workload and a supervisor verify it", async () => {
    signIn(world.staff.userId);
    const fields = {
      periodId: world.period,
      itemId: world.teaching,
      activityDate: today,
      title: "อบรมผู้ใช้",
      quantity: "2",
    };
    const recordId = await created(recordActions.createRecordAction, fields);
    await ok(recordActions.updateRecordAction, { recordId, ...fields, quantity: "4" });
    await ok(recordActions.submitRecordAction, { recordId });

    const decide = async (decision: string, comment = "") => {
      const approval = await prisma.workloadApproval.findFirstOrThrow({
        where: { recordId, status: "PENDING" },
      });
      return run(recordActions.decideRecordAction, {
        recordId,
        approvalId: approval.id,
        decision,
        comment,
      });
    };

    // Staff do not hold the verification permission.
    await expect(decide("VERIFY")).resolves.toMatchObject({ status: "error" });
    signIn(world.leader.userId);
    await expect(decide("RETURN", "ระบุหัวข้ออบรม")).resolves.toMatchObject({
      status: "success",
    });
    signIn(world.staff.userId);
    await ok(recordActions.submitRecordAction, { recordId });
    signIn(world.leader.userId);
    await expect(decide("VERIFY")).resolves.toMatchObject({ status: "success" });

    const record = await prisma.workloadRecord.findUniqueOrThrow({ where: { id: recordId } });
    expect([record.status, record.totalScore.toFixed(2)]).toEqual(["VERIFIED", "10.00"]);

    signIn(world.staff.userId);
    const other = await created(recordActions.createRecordAction, fields);
    await ok(recordActions.cancelRecordAction, { recordId: other });
  });

  it("removes evidence through its action", async () => {
    signIn(world.staff.userId);
    const recordId = await created(recordActions.createRecordAction, {
      periodId: world.period,
      itemId: world.support,
      activityDate: today,
      title: "ให้บริการ",
      quantity: "1",
    });
    const evidence = await prisma.workloadEvidence.create({
      data: {
        recordId,
        originalName: "a.pdf",
        storageKey: `workload/${recordId}/a.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 1,
        sha256: "a".repeat(64),
        uploadedById: world.staff.userId,
      },
    });

    await ok(recordActions.deleteEvidenceAction, { recordId, evidenceId: evidence.id });

    expect(
      await prisma.workloadEvidence.findUniqueOrThrow({ where: { id: evidence.id } }),
    ).toMatchObject({ deletedById: world.staff.userId });
  });

  it("configures the hierarchy and periods", async () => {
    signIn(world.admin);
    const level = { sortOrder: "1", isActive: "on" };
    await ok(configActions.saveWorkloadCategoryAction, {
      ...level,
      code: "ACADEMIC",
      name: "วิชาการ",
    });
    const category = await prisma.workloadCategory.findUniqueOrThrow({
      where: { code: "ACADEMIC" },
    });
    await ok(configActions.saveWorkloadGroupAction, {
      ...level,
      code: "RESEARCH",
      name: "วิจัย",
      categoryId: category.id,
    });
    const group = await prisma.workloadGroup.findUniqueOrThrow({ where: { code: "RESEARCH" } });
    const item = {
      ...level,
      groupId: group.id,
      code: "PAPER",
      name: "บทความ",
      unitName: "เรื่อง",
      scorePerUnit: "5",
      minEvidenceCount: "1",
    };
    await ok(configActions.saveWorkloadItemAction, item);
    const saved = await prisma.workloadItem.findUniqueOrThrow({ where: { code: "PAPER" } });
    await ok(configActions.saveWorkloadItemAction, { ...item, id: saved.id, scorePerUnit: "6" });
    const { startDate, endDate } = fiscalYearRange(yearBe);
    await ok(configActions.saveWorkloadPeriodAction, {
      code: "EXTRA",
      name: "รอบพิเศษ",
      fiscalYearId: world.fiscalYear,
      startDate: startDate.toISOString().slice(0, 10),
      endDate: endDate.toISOString().slice(0, 10),
    });
    const period = await prisma.workloadPeriod.findUniqueOrThrow({ where: { code: "EXTRA" } });
    await ok(configActions.setWorkloadPeriodStatusAction, {
      periodId: period.id,
      status: "OPEN",
    });

    expect(
      (
        await prisma.workloadItem.findUniqueOrThrow({ where: { id: saved.id } })
      ).scorePerUnit.toFixed(2),
    ).toBe("6.00");
  });
});
