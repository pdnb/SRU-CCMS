/** Project planning, results and budget roll-up on top of the Phase 4 registry. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { createBudgetItem, recordExpenditure } from "@/modules/project-budget/ledger-service";
import { createBudgetPlan, setBudgetPlanStatus } from "@/modules/project-budget/plan-service";
import {
  addMilestone,
  getProjectPlanning,
  removeMilestone,
  saveProjectResult,
  setProjectObjective,
  updateMilestone,
} from "@/modules/project-budget/project-planning-service";
import { seedIdentityData } from "../helpers/seed";
import { as, createPhase6World, day, TODAY, type Phase6World } from "../helpers/phase6";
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

const planning = async (userId: string, projectId = world.project) =>
  getProjectPlanning(projectId, (await as(userId))[1]);

describe("project planning", () => {
  it("keeps the objective and milestones in due-date order", async () => {
    const session = await as(world.head.userId);
    await setProjectObjective(world.project, "ปรับปรุงเครือข่าย", ...session);
    await addMilestone(world.project, { name: "ติดตั้ง", dueDate: day("2026-05-01") }, ...session);
    const survey = await addMilestone(
      world.project,
      { name: "สำรวจ", dueDate: day("2026-04-01") },
      ...session,
    );
    await updateMilestone(
      survey,
      { name: "สำรวจพื้นที่", dueDate: day("2026-04-02"), completedOn: day("2026-03-10") },
      ...session,
      TODAY,
    );

    const result = await planning(world.head.userId);

    expect(result.objective).toBe("ปรับปรุงเครือข่าย");
    expect(result.milestones.map((row) => [row.name, row.completedOn !== null])).toEqual([
      ["สำรวจพื้นที่", true],
      ["ติดตั้ง", false],
    ]);
    expect(result.canManage).toBe(true);
  });

  it("does not record completion in the future", async () => {
    const session = await as(world.admin);
    const id = await addMilestone(
      world.project,
      { name: "สำรวจ", dueDate: day("2026-04-01") },
      ...session,
    );

    await expect(
      updateMilestone(
        id,
        { name: "สำรวจ", dueDate: day("2026-04-01"), completedOn: day("2026-03-16") },
        ...session,
        TODAY,
      ),
    ).rejects.toMatchObject({ code: "DATE_IN_FUTURE" });
  });

  it("removes a milestone and keeps an audit entry", async () => {
    const session = await as(world.admin);
    const id = await addMilestone(
      world.project,
      { name: "ยกเลิกได้", dueDate: day("2026-04-01") },
      ...session,
    );

    await removeMilestone(id, ...session);

    expect(await prisma.projectMilestone.count()).toBe(0);
    expect(
      await prisma.auditLog.count({ where: { action: "work.project.milestone_removed" } }),
    ).toBe(1);
  });

  it("freezes the plan of a finished project", async () => {
    await prisma.project.update({ where: { id: world.project }, data: { status: "COMPLETED" } });

    await expect(
      addMilestone(
        world.project,
        { name: "สาย", dueDate: day("2026-04-01") },
        ...(await as(world.admin)),
      ),
    ).rejects.toMatchObject({ code: "PROJECT_LOCKED" });
  });
});

describe("project results", () => {
  const result = { summary: "ดำเนินการครบ", outputs: "ติดตั้ง 20 จุด" };

  it("keeps one result per project that can be revised", async () => {
    const session = await as(world.head.userId);
    await saveProjectResult(world.project, result, ...session);
    await prisma.project.update({ where: { id: world.project }, data: { status: "COMPLETED" } });
    await saveProjectResult(world.project, { ...result, summary: "ฉบับสมบูรณ์" }, ...session);

    expect((await planning(world.head.userId)).result).toMatchObject({
      summary: "ฉบับสมบูรณ์",
      outputs: "ติดตั้ง 20 จุด",
      recordedByName: expect.any(String),
    });
    expect(await prisma.projectResult.count()).toBe(1);
  });

  it.each(["PLANNING", "ON_HOLD", "CANCELLED"] as const)(
    "does not record results for a %s project",
    async (status) => {
      await prisma.project.update({ where: { id: world.project }, data: { status } });

      await expect(
        saveProjectResult(world.project, result, ...(await as(world.admin))),
      ).rejects.toMatchObject({ code: "RESULT_NOT_ALLOWED" });
    },
  );
});

describe("project planning authority", () => {
  it("hides projects outside the viewer's units", async () => {
    await expect(planning(world.head.userId, world.projectB)).rejects.toMatchObject({
      code: "PROJECT_NOT_FOUND",
    });
    await expect(
      setProjectObjective(world.projectB, "แทรก", ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "PROJECT_NOT_FOUND" });
  });

  it("never widens write authority with a broader read role", async () => {
    const both = await makeUser(
      [
        ["AUDITOR", "ALL"],
        ["DEPARTMENT_HEAD", "DEPARTMENT"],
      ],
      { departmentId: world.departmentA },
    );
    const session = await as(both.userId);

    expect((await planning(both.userId, world.projectB)).canManage).toBe(false);
    for (const attempt of [
      () => setProjectObjective(world.projectB, "แทรก", ...session),
      () => addMilestone(world.projectB, { name: "แทรก", dueDate: TODAY }, ...session),
      () => saveProjectResult(world.projectB, { summary: "แทรกผล" }, ...session),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
    }
    expect(await prisma.projectMilestone.count()).toBe(0);
  });

  it("lets staff read but not change", async () => {
    await expect(
      setProjectObjective(world.project, "แทรก", ...(await as(world.staff.userId))),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("shows the budget of a project only to budget readers", async () => {
    const session = await as(world.admin);
    const planId = await createBudgetPlan(
      {
        code: "BG69_P",
        name: "งบโครงการ",
        fiscalYearId: world.fiscalYear,
        departmentId: world.departmentA,
        fundingSource: "GOVERNMENT",
        totalAmount: "1000.00",
      },
      ...session,
    );
    const itemId = await createBudgetItem(
      planId,
      {
        categoryId: world.operating,
        projectId: world.project,
        name: "ค่าวัสดุ",
        initialAmount: "800.00",
      },
      ...session,
    );
    await setBudgetPlanStatus(planId, "ACTIVE", ...session);
    await recordExpenditure(
      itemId,
      {
        amount: "125.50",
        transactionDate: day("2026-03-01"),
        documentNo: "1",
        description: "วัสดุ",
      },
      ...session,
      TODAY,
    );

    expect((await planning(world.head.userId)).budget).toMatchObject({
      allocated: "800.00",
      spent: "125.50",
      remaining: "674.50",
      items: [{ planCode: "BG69_P", name: "ค่าวัสดุ" }],
    });
    expect((await planning(world.staff.userId)).budget).toBeNull();
  });
});
