import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DataScope } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { UserAccess } from "@/modules/identity/access";
import {
  createDepartment,
  getDepartmentDetail,
  updateDepartment,
} from "@/modules/organization/department-service";
import {
  assignPersonnel,
  createPersonnel,
  getPersonnelDetail,
  linkPersonnelUser,
  listPersonnel,
  updatePersonnel,
} from "@/modules/organization/personnel-service";
import { getPositionDetail } from "@/modules/organization/position-service";
import { personnelListQuerySchema, teamListQuerySchema } from "@/modules/organization/schemas";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import {
  addTeamMember,
  listTeamMemberCandidates,
  queryTeams,
  updateTeam,
} from "@/modules/organization/team-service";
import { clearUsers, createActor, seedIdentityData } from "../helpers/seed";
import {
  ALL_SCOPE,
  actorOf,
  clearOrganization,
  day,
  makeDepartment,
  makePersonnel,
  makePosition,
  makeTeam,
} from "../helpers/organization";

const OUT_OF_SCOPE = { code: "OUT_OF_SCOPE" };

describe("organization data scope (PostgreSQL)", () => {
  let actorId: string;
  let root: string;
  let child: string;
  let outside: string;
  let ownTeam: string;
  let siblingTeam: string;
  let me: string;
  let colleague: string;
  let stranger: string;
  let userId: string;
  let position: string;
  const actor = () => actorOf(actorId);

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    await clearOrganization();
    await clearUsers();
    actorId = await createActor();
    root = await makeDepartment(actorId);
    child = await makeDepartment(actorId, root);
    outside = await makeDepartment(actorId);
    ownTeam = await makeTeam(actorId, root);
    siblingTeam = await makeTeam(actorId, root);
    position = await makePosition(actorId);
    userId = (await prisma.user.create({ data: { username: "scoped-user" } })).id;
    me = await makePersonnel(actorId, root, { userId, positionId: position });
    colleague = await makePersonnel(actorId, child, { positionId: position });
    stranger = await makePersonnel(actorId, outside, { positionId: position });
    await addTeamMember(
      { teamId: ownTeam, personnelId: me, role: "LEADER", startDate: day("2021-01-01") },
      actor(),
      ALL_SCOPE,
    );
  });

  afterAll(async () => {
    await clearOrganization();
    await clearUsers();
    await prisma.$disconnect();
  });

  const scopeFor = (scope: DataScope) => resolveScopeContext({ id: userId, scope } as UserAccess);

  const visibleIds = async (scope: DataScope) =>
    (
      await listPersonnel(await scopeFor(scope), personnelListQuerySchema.parse({ pageSize: 50 }))
    ).rows
      .map((row) => row.id)
      .sort();

  const departmentInput = async (id: string) => {
    const row = await prisma.department.findUniqueOrThrow({ where: { id } });
    return {
      departmentId: id,
      code: row.code,
      name: row.name,
      sortOrder: row.sortOrder,
      isActive: true,
    };
  };

  it("lists exactly the personnel each scope may see", async () => {
    expect(await visibleIds("ALL")).toEqual([me, colleague, stranger].sort());
    expect(await visibleIds("DEPARTMENT")).toEqual([me, colleague].sort());
    expect(await visibleIds("TEAM")).toEqual([me]);
    expect(await visibleIds("SELF")).toEqual([me]);
  });

  it("blocks direct access to a record outside the scope", async () => {
    await expect(getPersonnelDetail(stranger, await scopeFor("DEPARTMENT"))).rejects.toMatchObject(
      OUT_OF_SCOPE,
    );
  });

  it("shows only own teams to SELF scope", async () => {
    const { rows: teams } = await queryTeams(await scopeFor("SELF"), teamListQuerySchema.parse({}));

    expect(teams.map((team) => team.id)).toEqual([ownTeam]);
  });

  it("does not leak out-of-scope people through department detail", async () => {
    await makePersonnel(actorId, root);

    const department = await getDepartmentDetail(root, await scopeFor("SELF"));

    expect(department.currentPersonnel.map((row) => row.personnel.id)).toEqual([me]);
    expect(department.teams.map((team) => team.id)).toEqual([ownTeam]);
  });

  it("does not leak out-of-scope people through position detail", async () => {
    const detail = await getPositionDetail(position, await scopeFor("DEPARTMENT"));

    expect(detail.assignments.map((row) => row.personnel.id).sort()).toEqual(
      [me, colleague].sort(),
    );
  });

  it("never lets SELF scope change its own assignment", async () => {
    await expect(
      assignPersonnel(
        { personnelId: me, departmentId: root, startDate: day("2022-01-01") },
        actor(),
        await scopeFor("SELF"),
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("never lets SELF scope create or edit personnel", async () => {
    const self = await scopeFor("SELF");

    await expect(
      createPersonnel(
        {
          employeeCode: "SELF-NEW",
          firstName: "ก",
          lastName: "ข",
          status: "ACTIVE",
          departmentId: root,
          startDate: day("2022-01-01"),
        },
        actor(),
        self,
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
    await expect(
      updatePersonnel({ personnelId: me, firstName: "ก", lastName: "ข" }, actor(), self),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("never lets SELF scope change a team or its members", async () => {
    const self = await scopeFor("SELF");
    const team = await prisma.team.findUniqueOrThrow({ where: { id: ownTeam } });

    await expect(
      updateTeam(
        ownTeam,
        { departmentId: root, code: team.code, name: "เปลี่ยนชื่อ", isActive: true },
        actor(),
        self,
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
    await expect(
      addTeamMember(
        { teamId: ownTeam, personnelId: colleague, role: "MEMBER", startDate: day("2022-01-01") },
        actor(),
        self,
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("lets a TEAM leader add people of the team's department, but nobody else", async () => {
    const scope = await scopeFor("TEAM");
    const newcomer = await makePersonnel(actorId, root);
    const add = (teamId: string, personnelId: string) =>
      addTeamMember(
        { teamId, personnelId, role: "MEMBER", startDate: day("2022-01-01") },
        actor(),
        scope,
      );

    await add(ownTeam, newcomer);

    await expect(add(ownTeam, stranger)).rejects.toMatchObject(OUT_OF_SCOPE);
    await expect(add(siblingTeam, newcomer)).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("does not let a TEAM-scoped plain member manage that team", async () => {
    await addTeamMember(
      { teamId: siblingTeam, personnelId: me, role: "MEMBER", startDate: day("2021-01-01") },
      actor(),
      ALL_SCOPE,
    );
    const newcomer = await makePersonnel(actorId, root);

    await expect(
      addTeamMember(
        {
          teamId: siblingTeam,
          personnelId: newcomer,
          role: "MEMBER",
          startDate: day("2022-01-01"),
        },
        actor(),
        await scopeFor("TEAM"),
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("offers only addable people as team member candidates", async () => {
    const newcomer = await makePersonnel(actorId, root);

    const candidates = (await listTeamMemberCandidates(ownTeam, await scopeFor("TEAM"))).map(
      (row) => row.id,
    );

    expect(candidates).toEqual([newcomer]);
  });

  it("keeps DEPARTMENT scope from creating departments outside its subtree", async () => {
    const scope = await scopeFor("DEPARTMENT");
    const base = { name: "หน่วยงานใหม่", sortOrder: 0, isActive: true };

    await expect(
      createDepartment({ ...base, code: "NEW_ROOT" }, actor(), scope),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
    await expect(
      createDepartment({ ...base, code: "NEW_OUT", parentId: outside }, actor(), scope),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
    await createDepartment({ ...base, code: "NEW_IN", parentId: child }, actor(), scope);
  });

  it("keeps DEPARTMENT scope from moving a department out of its subtree", async () => {
    const scope = await scopeFor("DEPARTMENT");
    const input = await departmentInput(child);

    await expect(
      updateDepartment({ ...input, parentId: outside }, actor(), scope),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
    await expect(updateDepartment(input, actor(), scope)).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("lets DEPARTMENT scope edit its own top department without moving it", async () => {
    await updateDepartment(
      { ...(await departmentInput(root)), name: "ชื่อใหม่" },
      actor(),
      await scopeFor("DEPARTMENT"),
    );

    expect((await prisma.department.findUniqueOrThrow({ where: { id: root } })).name).toBe("ชื่อใหม่");
  });

  it("reserves linking a user account for organization-wide scope", async () => {
    const spare = await prisma.user.create({ data: { username: "spare-user" } });

    await expect(
      linkPersonnelUser(colleague, spare.id, actor(), await scopeFor("DEPARTMENT")),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("reserves linking at creation time for organization-wide scope", async () => {
    const spare = await prisma.user.create({ data: { username: "spare-user" } });

    await expect(
      createPersonnel(
        {
          employeeCode: "LINK-NEW",
          firstName: "ก",
          lastName: "ข",
          status: "ACTIVE",
          departmentId: child,
          userId: spare.id,
          startDate: day("2022-01-01"),
        },
        actor(),
        await scopeFor("DEPARTMENT"),
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });
});
