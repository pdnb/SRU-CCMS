import { describe, expect, it } from "vitest";
import {
  isDepartmentInScope,
  isPersonnelInScope,
  isTeamInScope,
  scopePersonnelWhere,
  type ScopeContext,
} from "@/modules/organization/scope";

const allScope: ScopeContext = {
  scope: "ALL",
  personnelId: null,
  departmentIds: [],
  teamIds: [],
};

const departmentScope: ScopeContext = {
  scope: "DEPARTMENT",
  personnelId: "p1",
  departmentIds: ["dept-1", "dept-2"],
  teamIds: [],
};

const teamScope: ScopeContext = {
  scope: "TEAM",
  personnelId: "p1",
  departmentIds: ["dept-1"],
  teamIds: ["team-1"],
};

const selfScope: ScopeContext = {
  scope: "SELF",
  personnelId: "p1",
  departmentIds: ["dept-1"],
  teamIds: [],
};

describe("scopePersonnelWhere", () => {
  it("allows everything in ALL scope", () => {
    expect(scopePersonnelWhere(allScope)).toEqual({});
  });

  it("filters by current department in DEPARTMENT scope", () => {
    expect(scopePersonnelWhere(departmentScope)).toEqual({
      assignments: {
        some: { endDate: null, departmentId: { in: ["dept-1", "dept-2"] } },
      },
    });
  });

  it("filters by current team in TEAM scope", () => {
    expect(scopePersonnelWhere(teamScope)).toEqual({
      teamMemberships: {
        some: { endDate: null, teamId: { in: ["team-1"] } },
      },
    });
  });

  it("filters to the linked person in SELF scope", () => {
    expect(scopePersonnelWhere(selfScope)).toEqual({ id: "p1" });
  });

  it("returns an impossible filter when SELF has no linked personnel", () => {
    const where = scopePersonnelWhere({ ...selfScope, personnelId: null });
    expect(where).toMatchObject({ id: "00000000-0000-0000-0000-000000000000" });
  });
});

describe("isPersonnelInScope", () => {
  const person = { id: "p1", departmentId: "dept-2", teamIds: ["team-1"] };

  it("ALL sees everyone", () => {
    expect(isPersonnelInScope(allScope, person)).toBe(true);
  });

  it("DEPARTMENT matches by current department", () => {
    expect(isPersonnelInScope(departmentScope, person)).toBe(true);
    expect(isPersonnelInScope(departmentScope, { ...person, departmentId: "dept-9" })).toBe(false);
  });

  it("TEAM matches by shared team", () => {
    expect(isPersonnelInScope(teamScope, person)).toBe(true);
    expect(isPersonnelInScope(teamScope, { ...person, teamIds: ["team-9"] })).toBe(false);
  });

  it("SELF matches only the linked person", () => {
    expect(isPersonnelInScope(selfScope, person)).toBe(true);
    expect(isPersonnelInScope(selfScope, { ...person, id: "p2" })).toBe(false);
  });
});

describe("isDepartmentInScope / isTeamInScope", () => {
  it("checks department ids", () => {
    expect(isDepartmentInScope(departmentScope, "dept-1")).toBe(true);
    expect(isDepartmentInScope(departmentScope, "dept-9")).toBe(false);
    expect(isDepartmentInScope(allScope, "any")).toBe(true);
  });

  it("checks team or department depending on scope", () => {
    expect(isTeamInScope(teamScope, "dept-1", "team-1")).toBe(true);
    expect(isTeamInScope(teamScope, "dept-1", "team-9")).toBe(false);
    expect(isTeamInScope(departmentScope, "dept-1", "team-99")).toBe(true);
    expect(isTeamInScope(departmentScope, "dept-9", "team-1")).toBe(false);
  });
});
