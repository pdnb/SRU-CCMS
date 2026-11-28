/** Form choices must only offer what the server would accept. (PostgreSQL) */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  listPlanningFormOptions,
  listTaskFormOptions,
} from "@/modules/work-management/form-options-service";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { as } from "../helpers/work-flows";

describe("task form options", () => {
  let world: WorkWorld;

  const optionsFor = async (userId: string) => listTaskFormOptions((await as(userId))[1]);

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    world = await createWorkWorld();
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("offers an administrator every unit and active person", async () => {
    const options = await optionsFor(world.admin);

    expect(options.departments.map((d) => d.id).sort()).toEqual(
      [world.departmentA, world.departmentB].sort(),
    );
    expect(options.people).toHaveLength(6);
    expect(options.workflows).toMatchObject([{ id: world.workflowId }]);
  });

  it("limits a department head to their department", async () => {
    const options = await optionsFor(world.head.userId);

    expect(options.departments.map((d) => d.id)).toEqual([world.departmentA]);
    expect(options.people.map((p) => p.id)).not.toContain(world.outsider.personnelId);
    expect(options.people.map((p) => p.id)).toContain(world.staff.personnelId);
  });

  it("limits a team leader to the team they lead and its members", async () => {
    const options = await optionsFor(world.leader.userId);

    expect(options.teams.map((t) => t.id)).toEqual([world.teamA]);
    expect(options.departments.map((d) => d.id)).toEqual([world.departmentA]);
    expect(options.people.map((p) => p.id).sort()).toEqual(
      [world.leader.personnelId, world.staff.personnelId, world.colleague.personnelId].sort(),
    );
  });

  it("offers nothing to someone who cannot manage tasks", async () => {
    const options = await optionsFor(world.staff.userId);

    expect(options).toMatchObject({ departments: [], teams: [], people: [] });
  });

  it("offers planning choices only for departments the manager covers", async () => {
    await prisma.fiscalYear.createMany({
      data: [
        { year: 2570, startDate: new Date("2026-10-01"), endDate: new Date("2027-09-30") },
        {
          year: 2569,
          startDate: new Date("2025-10-01"),
          endDate: new Date("2026-09-30"),
          isClosed: true,
        },
      ],
    });
    const options = await listPlanningFormOptions(
      (await as(world.head.userId))[1],
      "work.plans.manage",
    );

    expect(options.departments.map((d) => d.id)).toEqual([world.departmentA]);
    expect(options.fiscalYears.map((y) => y.year)).toEqual([2570]);
    expect(options.managers.map((p) => p.id)).not.toContain(world.outsider.personnelId);

    const leader = await listPlanningFormOptions(
      (await as(world.leader.userId))[1],
      "work.plans.manage",
    );
    expect(leader).toMatchObject({ departments: [], managers: [] });
  });
});
