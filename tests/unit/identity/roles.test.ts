import { describe, expect, it } from "vitest";
import { ALL_PERMISSION_CODES } from "@/modules/identity/permissions";
import {
  DEFAULT_OAUTH_ROLE,
  SYSTEM_ROLES,
  SUPER_ADMIN_ROLE,
  getSystemRole,
} from "@/modules/identity/roles";

describe("role definitions", () => {
  it("defines the eight initial roles from the master specification", () => {
    const codes = SYSTEM_ROLES.map((role) => role.code);
    expect(codes).toEqual([
      "SUPER_ADMIN",
      "DIRECTOR",
      "DEPUTY_DIRECTOR",
      "DEPARTMENT_HEAD",
      "TEAM_LEADER",
      "STAFF",
      "AUDITOR",
      "SERVICE_USER",
    ]);
  });

  it("has unique role codes", () => {
    const codes = SYSTEM_ROLES.map((role) => role.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("grants SUPER_ADMIN every permission", () => {
    const superAdmin = getSystemRole(SUPER_ADMIN_ROLE)!;
    expect([...superAdmin.permissions].sort()).toEqual([...ALL_PERMISSION_CODES].sort());
  });

  it("only references real permission codes", () => {
    const valid = new Set(ALL_PERMISSION_CODES);
    for (const role of SYSTEM_ROLES) {
      for (const permission of role.permissions) {
        expect(valid.has(permission)).toBe(true);
      }
    }
  });

  it("defines a valid default OAuth role", () => {
    expect(getSystemRole(DEFAULT_OAUTH_ROLE)).toBeDefined();
  });
});
