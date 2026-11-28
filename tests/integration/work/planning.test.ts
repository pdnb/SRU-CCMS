/** Work plans and projects (PostgreSQL). */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  createProject,
  getProjectDetail,
  queryProjects,
  setProjectStatus,
  updateProject,
} from "@/modules/work-management/project-service";
import {
  createWorkPlan,
  getWorkPlanDetail,
  queryWorkPlans,
  setWorkPlanStatus,
  updateWorkPlan,
} from "@/modules/work-management/work-plan-service";
import { cancelTask } from "@/modules/work-management/task-service";
import { projectListQuerySchema, workPlanListQuerySchema } from "@/modules/work-management/schemas";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, day, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { as, decide, newTask, submittedTask } from "../helpers/work-flows";

describe("work plans and projects", () => {
  let world: WorkWorld;
  let fiscalYearId: string;

  const planInput = (overrides = {}) => ({
    code: "PLAN-2570",
    name: "แผนปฏิบัติการ 2570",
    fiscalYearId,
    departmentId: world.departmentA,
    ...overrides,
  });
  const projectInput = (overrides = {}) => ({
    code: "PRJ-001",
    name: "ปรับปรุง Wi-Fi",
    departmentId: world.departmentA,
    ...overrides,
  });
  const newPlan = async (overrides = {}) =>
    createWorkPlan(planInput(overrides), ...(await as(world.head.userId)));
  const newProject = async (overrides = {}) =>
    createProject(projectInput(overrides), ...(await as(world.head.userId)));

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    world = await createWorkWorld();
    fiscalYearId = (
      await prisma.fiscalYear.create({
        data: { year: 2570, startDate: day("2026-10-01"), endDate: day("2027-09-30") },
      })
    ).id;
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("creates a plan with a project under it and audits both", async () => {
    const planId = await newPlan();
    const projectId = await newProject({
      workPlanId: planId,
      managerPersonnelId: world.leader.personnelId,
    });

    const detail = await getWorkPlanDetail(planId, (await as(world.head.userId))[1]);
    expect(detail.plan.status).toBe("DRAFT");
    expect(detail.projects.map((project) => project.id)).toEqual([projectId]);
    expect(detail.activity.map((entry) => entry.action)).toContain("work.plan.created");
    expect(
      await prisma.auditLog.count({
        where: { entityId: projectId, action: "work.project.created" },
      }),
    ).toBe(1);
  });

  it("limits changes to departments the manager covers", async () => {
    await expect(newPlan({ departmentId: world.departmentB })).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await expect(newProject({ departmentId: world.departmentB })).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await expect(
      createWorkPlan(planInput(), ...(await as(world.leader.userId))),
    ).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("rejects duplicate codes and closed fiscal years", async () => {
    await newPlan();
    await expect(newPlan()).rejects.toMatchObject({ code: "DUPLICATE_PLAN_CODE" });

    await prisma.fiscalYear.update({ where: { id: fiscalYearId }, data: { isClosed: true } });
    await expect(newPlan({ code: "PLAN-X" })).rejects.toMatchObject({
      code: "FISCAL_YEAR_CLOSED",
    });
  });

  it("follows the plan lifecycle and locks closed plans", async () => {
    const planId = await newPlan();
    const manager = await as(world.head.userId);

    await expect(setWorkPlanStatus(planId, "CLOSED", ...manager)).rejects.toMatchObject({
      code: "INVALID_STATUS_CHANGE",
    });
    await setWorkPlanStatus(planId, "ACTIVE", ...manager);
    const projectId = await newProject({ workPlanId: planId });
    await expect(setWorkPlanStatus(planId, "CLOSED", ...manager)).rejects.toMatchObject({
      code: "PLAN_HAS_OPEN_PROJECTS",
    });

    await setProjectStatus(projectId, "CANCELLED", ...manager);
    await setWorkPlanStatus(planId, "CLOSED", ...manager);

    await expect(updateWorkPlan(planId, planInput(), ...manager)).rejects.toMatchObject({
      code: "PLAN_LOCKED",
    });
    await expect(newProject({ code: "PRJ-002", workPlanId: planId })).rejects.toMatchObject({
      code: "PLAN_CLOSED",
    });
  });

  it("completes a project only when its tasks are finished, then refuses new tasks", async () => {
    const projectId = await newProject();
    const manager = await as(world.head.userId);
    await setProjectStatus(projectId, "ACTIVE", ...manager);
    const done = await submittedTask(world, { projectId });
    const open = await newTask(world, { projectId });
    await decide(done, world.head.userId);

    await expect(setProjectStatus(projectId, "COMPLETED", ...manager)).rejects.toMatchObject({
      code: "PROJECT_HAS_OPEN_TASKS",
    });
    await cancelTask(open, "ไม่ต้องทำ", ...manager);
    await setProjectStatus(projectId, "COMPLETED", ...manager);

    await expect(newTask(world, { projectId })).rejects.toMatchObject({ code: "PROJECT_CLOSED" });
    await expect(updateProject(projectId, projectInput(), ...manager)).rejects.toMatchObject({
      code: "PROJECT_LOCKED",
    });
  });

  it("derives progress from real task progress, ignoring cancelled tasks", async () => {
    const planId = await newPlan();
    const projectId = await newProject({ workPlanId: planId });
    const done = await submittedTask(world, { projectId });
    await decide(done, world.head.userId);
    await newTask(world, { projectId });
    const dropped = await newTask(world, { projectId });
    await cancelTask(dropped, "ซ้ำ", ...(await as(world.head.userId)));
    const context = (await as(world.head.userId))[1];

    const projects = await queryProjects(context, projectListQuerySchema.parse({}));
    expect(projects.rows).toMatchObject([
      { id: projectId, taskTotal: 2, taskCompleted: 1, progress: 50 },
    ]);
    const plans = await queryWorkPlans(context, workPlanListQuerySchema.parse({}));
    expect(plans.rows).toMatchObject([{ id: planId, projectCount: 1, progress: 50 }]);
  });

  it("shows departmental records only within scope", async () => {
    const planId = await newPlan();
    const projectId = await newProject();
    const outsider = (await as(world.outsider.userId))[1];
    const staff = (await as(world.staff.userId))[1];

    expect((await queryWorkPlans(outsider, workPlanListQuerySchema.parse({}))).total).toBe(0);
    expect((await queryProjects(staff, projectListQuerySchema.parse({}))).total).toBe(1);
    await expect(getWorkPlanDetail(planId, outsider)).rejects.toMatchObject({ httpStatus: 404 });
    await expect(getProjectDetail(projectId, outsider)).rejects.toMatchObject({
      httpStatus: 404,
    });
  });

  it("lists only the project tasks the viewer may see", async () => {
    const projectId = await newProject();
    const mine = await newTask(world, { projectId });
    await newTask(world, {
      projectId,
      assigneeIds: [world.colleague.personnelId],
      primaryId: world.colleague.personnelId,
    });

    const asStaff = await getProjectDetail(projectId, (await as(world.staff.userId))[1]);

    expect(asStaff.tasks.map((task) => task.id)).toEqual([mine]);
  });

  it("rejects an end date before the start date and an inactive manager", async () => {
    await expect(
      newProject({ startDate: day("2027-02-02"), endDate: day("2027-02-01") }),
    ).rejects.toMatchObject({ code: "INVALID_DATE_RANGE" });

    await prisma.personnel.update({
      where: { id: world.leader.personnelId },
      data: { status: "RETIRED" },
    });
    await expect(
      newProject({ managerPersonnelId: world.leader.personnelId }),
    ).rejects.toMatchObject({ code: "MANAGER_NOT_ACTIVE" });
  });
});
