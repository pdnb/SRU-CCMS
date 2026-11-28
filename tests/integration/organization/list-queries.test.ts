import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { createDepartment, queryDepartments } from "@/modules/organization/department-service";
import { listPersonnel } from "@/modules/organization/personnel-service";
import { createPosition, queryPositions } from "@/modules/organization/position-service";
import {
  departmentListQuerySchema,
  personnelListQuerySchema,
  positionListQuerySchema,
  teamListQuerySchema,
} from "@/modules/organization/schemas";
import { createTeam, queryTeams } from "@/modules/organization/team-service";
import { clearUsers, createActor, seedIdentityData } from "../helpers/seed";
import {
  ALL_SCOPE,
  actorOf,
  clearOrganization,
  makeDepartment,
  makePersonnel,
} from "../helpers/organization";

describe("organization list queries (PostgreSQL)", () => {
  let actorId: string;
  const codes = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOXTROT"];

  beforeAll(async () => {
    await seedIdentityData();
    await clearOrganization();
    await clearUsers();
    actorId = await createActor();
    const departmentId = await makeDepartment(actorId);

    for (const [index, code] of codes.entries()) {
      const shared = { code, name: `ชื่อ ${code}`, isActive: code !== "ECHO" };
      await createDepartment({ ...shared, sortOrder: index + 100 }, actorOf(actorId), ALL_SCOPE);
      await createPosition({ ...shared, level: index }, actorOf(actorId));
      await createTeam({ ...shared, isActive: true, departmentId }, actorOf(actorId), ALL_SCOPE);
    }
    await prisma.team.update({ where: { code: "ECHO" }, data: { isActive: false } });
    await makePersonnel(actorId, departmentId);
    await makePersonnel(actorId, departmentId);
  });

  afterAll(async () => {
    await clearOrganization();
    await clearUsers();
    await prisma.$disconnect();
  });

  it("filters, sorts and counts positions", async () => {
    const result = await queryPositions(
      positionListQuerySchema.parse({ status: "ACTIVE", sort: "code", order: "desc" }),
    );

    expect(result).toMatchObject({ total: 5, page: 1, totalPages: 1 });
    expect(result.rows.map((row) => row.code)).toEqual([
      "FOXTROT",
      "DELTA",
      "CHARLIE",
      "BRAVO",
      "ALPHA",
    ]);
  });

  it("paginates positions on the server", async () => {
    const result = await queryPositions(
      positionListQuerySchema.parse({ page: 2, pageSize: 5, sort: "code" }),
    );

    expect(result).toMatchObject({ total: 6, page: 2, totalPages: 2 });
    expect(result.rows.map((row) => row.code)).toEqual(["FOXTROT"]);
  });

  it("searches teams by name or code, case-insensitively", async () => {
    const result = await queryTeams(ALL_SCOPE, teamListQuerySchema.parse({ q: "char" }));

    expect(result.rows.map((row) => row.code)).toEqual(["CHARLIE"]);
  });

  it("filters teams by status", async () => {
    const result = await queryTeams(
      ALL_SCOPE,
      teamListQuerySchema.parse({ status: "INACTIVE", sort: "code" }),
    );

    expect(result.rows.map((row) => row.code)).toEqual(["ECHO"]);
  });

  it("keeps tree order by default and paginates departments", async () => {
    const result = await queryDepartments(
      ALL_SCOPE,
      departmentListQuerySchema.parse({ page: 2, pageSize: 5 }),
    );

    expect(result).toMatchObject({ total: 7, page: 2, totalPages: 2 });
    expect(result.rows.map((row) => row.code)).toEqual(["ECHO", "FOXTROT"]);
  });

  it("searches, filters and sorts departments", async () => {
    const result = await queryDepartments(
      ALL_SCOPE,
      departmentListQuerySchema.parse({ q: "ชื่อ", status: "ACTIVE", sort: "code", order: "desc" }),
    );

    expect(result.total).toBe(5);
    expect(result.rows[0]?.code).toBe("FOXTROT");
  });

  it("sorts personnel by employee code in both directions", async () => {
    const list = async (order: "asc" | "desc") =>
      (
        await listPersonnel(ALL_SCOPE, personnelListQuerySchema.parse({ sort: "code", order }))
      ).rows.map((row) => row.employeeCode);

    const ascending = await list("asc");
    expect(ascending).toEqual([...ascending].sort());
    expect(await list("desc")).toEqual([...ascending].reverse());
  });

  it("falls back to defaults for tampered query parameters", () => {
    expect(teamListQuerySchema.parse({ page: "-1", sort: "password", status: "x" })).toMatchObject({
      page: 1,
      sort: "name",
      status: "ALL",
    });
  });
});
