import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  createDepartment,
  deleteDepartment,
  getDepartmentDetail,
  listDepartments,
  updateDepartment,
} from "@/modules/organization/department-service";
import { deletePosition, updatePosition } from "@/modules/organization/position-service";
import {
  addTeamMember,
  createTeam,
  deleteTeam,
  updateTeam,
} from "@/modules/organization/team-service";
import { assignPersonnel } from "@/modules/organization/personnel-service";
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

describe("organization structure (PostgreSQL)", () => {
  let actorId: string;
  const actor = () => actorOf(actorId);

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    await clearOrganization();
    await clearUsers();
    actorId = await createActor();
  });

  afterAll(async () => {
    await clearOrganization();
    await clearUsers();
    await prisma.$disconnect();
  });

  const departmentInput = async (id: string) => {
    const row = await prisma.department.findUniqueOrThrow({ where: { id } });
    return {
      departmentId: id,
      code: row.code,
      name: row.name,
      parentId: row.parentId ?? undefined,
      sortOrder: row.sortOrder,
      isActive: row.isActive,
    };
  };

  it("builds a multi-level hierarchy with readable paths and audit records", async () => {
    const root = await makeDepartment(actorId);
    const child = await makeDepartment(actorId, root);
    const grandChild = await makeDepartment(actorId, child);

    const result = await listDepartments(ALL_SCOPE);

    expect(result.flat.map((row) => row.id)).toEqual([root, child, grandChild]);
    expect(result.flat.map((row) => row.depth)).toEqual([0, 1, 2]);
    expect(result.flat[2]!.path.split(" / ")).toHaveLength(3);
    expect(
      await prisma.auditLog.count({ where: { action: "organization.department.created" } }),
    ).toBe(3);
  });

  it("rejects duplicate department codes", async () => {
    const input = { code: "DUP", name: "หน่วยงานซ้ำ", sortOrder: 0, isActive: true };
    await createDepartment(input, actor(), ALL_SCOPE);

    await expect(createDepartment(input, actor(), ALL_SCOPE)).rejects.toMatchObject({
      code: "DUPLICATE_DEPARTMENT_CODE",
    });
  });

  it("refuses to move a department under its own descendant", async () => {
    const root = await makeDepartment(actorId);
    const child = await makeDepartment(actorId, root);

    await expect(
      updateDepartment({ ...(await departmentInput(root)), parentId: child }, actor(), ALL_SCOPE),
    ).rejects.toMatchObject({ code: "DEPARTMENT_CYCLE" });
  });

  it("never lets two concurrent moves create a cycle", async () => {
    for (let round = 0; round < 15; round += 1) {
      const a = await makeDepartment(actorId);
      const b = await makeDepartment(actorId);
      const [inputA, inputB] = await Promise.all([departmentInput(a), departmentInput(b)]);

      await Promise.allSettled([
        updateDepartment({ ...inputA, parentId: b }, actor(), ALL_SCOPE),
        updateDepartment({ ...inputB, parentId: a }, actor(), ALL_SCOPE),
      ]);

      const rows = await prisma.department.findMany({ where: { id: { in: [a, b] } } });
      expect(rows.filter((row) => row.parentId !== null)).toHaveLength(1);
    }
  });

  it("only deletes a department that has no children, teams or history", async () => {
    const root = await makeDepartment(actorId);
    const child = await makeDepartment(actorId, root);
    await makeTeam(actorId, child);

    await expect(deleteDepartment(root, actor(), ALL_SCOPE)).rejects.toMatchObject({
      code: "DEPARTMENT_HAS_CHILDREN",
    });
    await expect(deleteDepartment(child, actor(), ALL_SCOPE)).rejects.toMatchObject({
      code: "DEPARTMENT_HAS_TEAMS",
    });

    const staffed = await makeDepartment(actorId);
    await makePersonnel(actorId, staffed);
    await expect(deleteDepartment(staffed, actor(), ALL_SCOPE)).rejects.toMatchObject({
      code: "DEPARTMENT_HAS_HISTORY",
    });

    const empty = await makeDepartment(actorId);
    await deleteDepartment(empty, actor(), ALL_SCOPE);
    expect(await prisma.department.findUnique({ where: { id: empty } })).toBeNull();
  });

  it("refuses to deactivate a department that still has current personnel", async () => {
    const dept = await makeDepartment(actorId);
    await makePersonnel(actorId, dept);

    await expect(
      updateDepartment({ ...(await departmentInput(dept)), isActive: false }, actor(), ALL_SCOPE),
    ).rejects.toMatchObject({ code: "DEPARTMENT_IN_USE" });
  });

  it("refuses new teams, children and assignments in an inactive department", async () => {
    const active = await makeDepartment(actorId);
    const closed = await makeDepartment(actorId);
    await updateDepartment(
      { ...(await departmentInput(closed)), isActive: false },
      actor(),
      ALL_SCOPE,
    );
    const person = await makePersonnel(actorId, active);
    const inactive = { code: "DEPARTMENT_INACTIVE" };

    await expect(makeTeam(actorId, closed)).rejects.toMatchObject(inactive);
    await expect(makeDepartment(actorId, closed)).rejects.toMatchObject(inactive);
    await expect(makePersonnel(actorId, closed)).rejects.toMatchObject(inactive);
    await expect(
      assignPersonnel(
        { personnelId: person, departmentId: closed, startDate: day("2021-01-01") },
        actor(),
        ALL_SCOPE,
      ),
    ).rejects.toMatchObject(inactive);
  });

  it("refuses to assign an inactive position", async () => {
    const dept = await makeDepartment(actorId);
    const position = await makePosition(actorId);
    const row = await prisma.position.findUniqueOrThrow({ where: { id: position } });
    await updatePosition(
      position,
      { code: row.code, name: row.name, level: row.level, isActive: false },
      actor(),
    );

    await expect(makePersonnel(actorId, dept, { positionId: position })).rejects.toMatchObject({
      code: "POSITION_INACTIVE",
    });
  });

  it("keeps positions that have assignment history", async () => {
    const dept = await makeDepartment(actorId);
    const position = await makePosition(actorId);
    await makePersonnel(actorId, dept, { positionId: position });

    await expect(deletePosition(position, actor())).rejects.toMatchObject({
      code: "POSITION_IN_USE",
    });
  });

  it("manages teams: duplicate code, history-protected delete and safe deactivation", async () => {
    const dept = await makeDepartment(actorId);
    const team = await makeTeam(actorId, dept);
    const row = await prisma.team.findUniqueOrThrow({ where: { id: team } });
    const person = await makePersonnel(actorId, dept);

    await expect(
      createTeam(
        { departmentId: dept, code: row.code, name: "ทีมซ้ำ", isActive: true },
        actor(),
        ALL_SCOPE,
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_TEAM_CODE" });

    await addTeamMember(
      { teamId: team, personnelId: person, role: "MEMBER", startDate: day("2021-01-01") },
      actor(),
      ALL_SCOPE,
    );

    await expect(deleteTeam(team, actor(), ALL_SCOPE)).rejects.toMatchObject({
      code: "TEAM_HAS_MEMBERS",
    });
    await expect(
      updateTeam(
        team,
        { departmentId: dept, code: row.code, name: row.name, isActive: false },
        actor(),
        ALL_SCOPE,
      ),
    ).rejects.toMatchObject({ code: "TEAM_HAS_MEMBERS" });
  });

  it("reports current personnel on the department detail", async () => {
    const dept = await makeDepartment(actorId);
    const person = await makePersonnel(actorId, dept);

    const detail = await getDepartmentDetail(dept, ALL_SCOPE);

    expect(detail.currentPersonnel.map((row) => row.personnel.id)).toEqual([person]);
  });
});
