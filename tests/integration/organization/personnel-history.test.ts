import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  assignPersonnel,
  linkPersonnelUser,
  setPersonnelStatus,
} from "@/modules/organization/personnel-service";
import { addTeamMember, endTeamMember, updateTeam } from "@/modules/organization/team-service";
import { clearUsers, createActor, seedIdentityData } from "../helpers/seed";
import {
  ALL_SCOPE,
  actorOf,
  clearOrganization,
  day,
  makeDepartment,
  makePersonnel,
  makeTeam,
} from "../helpers/organization";

const iso = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const inThreeDays = () => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);

describe("personnel and team history (PostgreSQL)", () => {
  let actorId: string;
  let deptA: string;
  let deptB: string;
  const actor = () => actorOf(actorId);

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    await clearOrganization();
    await clearUsers();
    actorId = await createActor();
    deptA = await makeDepartment(actorId);
    deptB = await makeDepartment(actorId);
  });

  afterAll(async () => {
    await clearOrganization();
    await clearUsers();
    await prisma.$disconnect();
  });

  const assignments = (personnelId: string) =>
    prisma.personnelAssignment.findMany({
      where: { personnelId },
      orderBy: { startDate: "asc" },
    });

  const join = (
    teamId: string,
    personnelId: string,
    start: string,
    role: "MEMBER" | "LEADER" = "MEMBER",
  ) => addTeamMember({ teamId, personnelId, role, startDate: day(start) }, actor(), ALL_SCOPE);

  const leave = async (personnelId: string, end: string) => {
    const member = await prisma.teamMember.findFirstOrThrow({
      where: { personnelId, endDate: null },
    });
    await endTeamMember(member.id, day(end), actor(), ALL_SCOPE);
  };

  it("keeps the previous assignment closed on the day before a transfer", async () => {
    const person = await makePersonnel(actorId, deptA);

    await assignPersonnel(
      { personnelId: person, departmentId: deptB, startDate: day("2022-06-01") },
      actor(),
      ALL_SCOPE,
    );

    const rows = await assignments(person);
    expect(rows.map((row) => [row.departmentId, iso(row.startDate), iso(row.endDate)])).toEqual([
      [deptA, "2020-01-01", "2022-05-31"],
      [deptB, "2022-06-01", null],
    ]);
  });

  it("lets one person belong to several teams with one leader per team", async () => {
    const first = await makeTeam(actorId, deptA);
    const second = await makeTeam(actorId, deptA);
    const person = await makePersonnel(actorId, deptA);
    const other = await makePersonnel(actorId, deptA);

    await join(first, person, "2021-01-01", "LEADER");
    await join(second, person, "2021-01-01");

    expect(await prisma.teamMember.count({ where: { personnelId: person, endDate: null } })).toBe(
      2,
    );
    await expect(join(first, other, "2021-02-01", "LEADER")).rejects.toMatchObject({
      code: "TEAM_LEADER_EXISTS",
    });
    await expect(join(first, person, "2021-02-01")).rejects.toMatchObject({
      code: "ALREADY_TEAM_MEMBER",
    });
  });

  it("preserves a closed membership and allows rejoining later", async () => {
    const team = await makeTeam(actorId, deptA);
    const person = await makePersonnel(actorId, deptA);
    await join(team, person, "2021-01-01");

    await leave(person, "2021-12-31");
    await join(team, person, "2023-01-01");

    const rows = await prisma.teamMember.findMany({
      where: { personnelId: person },
      orderBy: { startDate: "asc" },
    });
    expect(rows.map((row) => [iso(row.startDate), iso(row.endDate)])).toEqual([
      ["2021-01-01", "2021-12-31"],
      ["2023-01-01", null],
    ]);
  });

  it("rejects a rejoin that overlaps an earlier membership of the same team", async () => {
    const team = await makeTeam(actorId, deptA);
    const person = await makePersonnel(actorId, deptA);
    await join(team, person, "2021-01-01");
    await leave(person, "2021-12-31");

    await expect(join(team, person, "2021-06-01")).rejects.toMatchObject({
      code: "PERIOD_OVERLAP",
    });
  });

  it("rejects a new leader period that overlaps a former leader", async () => {
    const team = await makeTeam(actorId, deptA);
    const first = await makePersonnel(actorId, deptA);
    const second = await makePersonnel(actorId, deptA);
    await join(team, first, "2021-01-01", "LEADER");
    await leave(first, "2021-12-31");

    await expect(join(team, second, "2021-06-01", "LEADER")).rejects.toMatchObject({
      code: "PERIOD_OVERLAP",
    });
  });

  it("closes open periods on retirement and keeps all rows", async () => {
    const team = await makeTeam(actorId, deptA);
    const person = await makePersonnel(actorId, deptA);
    await join(team, person, "2021-01-01");

    await setPersonnelStatus(person, "RETIRED", day("2024-09-30"), actor(), ALL_SCOPE);

    expect((await assignments(person)).map((row) => iso(row.endDate))).toEqual(["2024-09-30"]);
    const memberships = await prisma.teamMember.findMany({ where: { personnelId: person } });
    expect(memberships.map((row) => iso(row.endDate))).toEqual(["2024-09-30"]);
  });

  it("rejects a post-reactivation assignment that overlaps closed history", async () => {
    const person = await makePersonnel(actorId, deptA);
    await setPersonnelStatus(person, "INACTIVE", day("2024-09-30"), actor(), ALL_SCOPE);
    await setPersonnelStatus(person, "ACTIVE", undefined, actor(), ALL_SCOPE);

    await expect(
      assignPersonnel(
        { personnelId: person, departmentId: deptB, startDate: day("2023-01-01") },
        actor(),
        ALL_SCOPE,
      ),
    ).rejects.toMatchObject({ code: "PERIOD_OVERLAP" });
    expect(await assignments(person)).toHaveLength(1);
  });

  it("rejects effective dates in the future", async () => {
    const team = await makeTeam(actorId, deptA);
    const person = await makePersonnel(actorId, deptA);
    const expected = { code: "DATE_IN_FUTURE" };

    await expect(
      assignPersonnel(
        { personnelId: person, departmentId: deptB, startDate: inThreeDays() },
        actor(),
        ALL_SCOPE,
      ),
    ).rejects.toMatchObject(expected);
    await expect(
      addTeamMember(
        { teamId: team, personnelId: person, role: "MEMBER", startDate: inThreeDays() },
        actor(),
        ALL_SCOPE,
      ),
    ).rejects.toMatchObject(expected);
    await expect(
      setPersonnelStatus(person, "RETIRED", inThreeDays(), actor(), ALL_SCOPE),
    ).rejects.toMatchObject(expected);
    await expect(makePersonnel(actorId, deptA, { startDate: inThreeDays() })).rejects.toMatchObject(
      expected,
    );
  });

  it("rejects ending a membership on a future date", async () => {
    const team = await makeTeam(actorId, deptA);
    const person = await makePersonnel(actorId, deptA);
    await join(team, person, "2021-01-01");
    const member = await prisma.teamMember.findFirstOrThrow({ where: { personnelId: person } });

    await expect(endTeamMember(member.id, inThreeDays(), actor(), ALL_SCOPE)).rejects.toMatchObject(
      { code: "DATE_IN_FUTURE" },
    );
  });

  it("refuses new members in an inactive team", async () => {
    const team = await makeTeam(actorId, deptA);
    const row = await prisma.team.findUniqueOrThrow({ where: { id: team } });
    await updateTeam(
      team,
      { departmentId: deptA, code: row.code, name: row.name, isActive: false },
      actor(),
      ALL_SCOPE,
    );
    const person = await makePersonnel(actorId, deptA);

    await expect(join(team, person, "2021-01-01")).rejects.toMatchObject({ code: "TEAM_INACTIVE" });
  });

  it("maps a user account to at most one personnel record", async () => {
    const user = await prisma.user.create({ data: { username: "mapped-user" } });
    const first = await makePersonnel(actorId, deptA, { userId: user.id });
    const second = await makePersonnel(actorId, deptA);

    await expect(linkPersonnelUser(second, user.id, actor(), ALL_SCOPE)).rejects.toMatchObject({
      code: "USER_ALREADY_LINKED",
    });

    await linkPersonnelUser(first, undefined, actor(), ALL_SCOPE);
    await linkPersonnelUser(second, user.id, actor(), ALL_SCOPE);
    expect((await prisma.personnel.findUniqueOrThrow({ where: { id: second } })).userId).toBe(
      user.id,
    );
  });

  describe("database guarantees (bypassing the services)", () => {
    it("rejects overlapping assignment periods", async () => {
      const person = await makePersonnel(actorId, deptA);

      await expect(
        prisma.personnelAssignment.create({
          data: {
            personnelId: person,
            departmentId: deptB,
            startDate: day("2019-01-01"),
            endDate: day("2020-06-30"),
          },
        }),
      ).rejects.toThrow();
    });

    it("rejects overlapping membership periods", async () => {
      const team = await makeTeam(actorId, deptA);
      const person = await makePersonnel(actorId, deptA);
      await join(team, person, "2021-01-01");

      await expect(
        prisma.teamMember.create({
          data: {
            teamId: team,
            personnelId: person,
            startDate: day("2020-01-01"),
            endDate: day("2021-06-30"),
          },
        }),
      ).rejects.toThrow();
    });

    it("does not cascade-delete membership history with a team", async () => {
      const team = await makeTeam(actorId, deptA);
      const person = await makePersonnel(actorId, deptA);
      await join(team, person, "2021-01-01");

      await expect(prisma.team.delete({ where: { id: team } })).rejects.toThrow();
      expect(await prisma.teamMember.count()).toBe(1);
    });

    it("does not cascade-delete history with a person", async () => {
      const person = await makePersonnel(actorId, deptA);

      await expect(prisma.personnel.delete({ where: { id: person } })).rejects.toThrow();
      expect(await prisma.personnelAssignment.count()).toBe(1);
    });
  });
});
