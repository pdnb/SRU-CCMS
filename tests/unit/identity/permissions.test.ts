import { describe, expect, it } from "vitest";
import { DataScope } from "@/generated/prisma/enums";
import {
  DATA_SCOPE_RANK,
  ALL_PERMISSION_CODES,
  PERMISSIONS,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  isPermissionCode,
  isScopeAtLeast,
  strongestScope,
} from "@/modules/identity/permissions";

describe("permission catalog integrity", () => {
  it("has unique permission codes", () => {
    const codes = PERMISSIONS.map((permission) => permission.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("exposes every code through ALL_PERMISSION_CODES", () => {
    expect(ALL_PERMISSION_CODES.length).toBe(PERMISSIONS.length);
  });
});

describe("hasPermission", () => {
  it("matches an exact grant", () => {
    expect(hasPermission(["system.users.read"], "system.users.read")).toBe(true);
  });

  it("rejects a missing grant", () => {
    expect(hasPermission(["system.users.read"], "system.users.create")).toBe(false);
  });

  it("supports the global wildcard", () => {
    expect(hasPermission(["*"], "system.audit.read")).toBe(true);
  });

  it("supports module wildcards", () => {
    expect(hasPermission(["system.users.*"], "system.users.create")).toBe(true);
  });

  it("does not let a module wildcard leak to another module", () => {
    expect(hasPermission(["system.users.*"], "system.roles.read")).toBe(false);
  });

  it("treats an empty grant list as no access", () => {
    expect(hasPermission([], "dashboard.view")).toBe(false);
  });
});

describe("hasAnyPermission / hasAllPermissions", () => {
  const granted = ["dashboard.view", "system.users.*"];

  it("any: true when one matches", () => {
    expect(hasAnyPermission(granted, ["system.roles.read", "system.users.read"])).toBe(true);
  });

  it("any: false when none match", () => {
    expect(hasAnyPermission(granted, ["system.roles.read", "system.audit.read"])).toBe(false);
  });

  it("all: true only when every required code matches", () => {
    expect(hasAllPermissions(granted, ["dashboard.view", "system.users.read"])).toBe(true);
    expect(hasAllPermissions(granted, ["dashboard.view", "system.roles.read"])).toBe(false);
  });
});

describe("data scope", () => {
  it("orders scopes SELF < TEAM < DEPARTMENT < ALL", () => {
    expect(DATA_SCOPE_RANK[DataScope.SELF]).toBeLessThan(DATA_SCOPE_RANK[DataScope.TEAM]);
    expect(DATA_SCOPE_RANK[DataScope.TEAM]).toBeLessThan(DATA_SCOPE_RANK[DataScope.DEPARTMENT]);
    expect(DATA_SCOPE_RANK[DataScope.DEPARTMENT]).toBeLessThan(DATA_SCOPE_RANK[DataScope.ALL]);
  });

  it("isScopeAtLeast reflects hierarchy", () => {
    expect(isScopeAtLeast(DataScope.ALL, DataScope.TEAM)).toBe(true);
    expect(isScopeAtLeast(DataScope.TEAM, DataScope.DEPARTMENT)).toBe(false);
    expect(isScopeAtLeast(DataScope.DEPARTMENT, DataScope.DEPARTMENT)).toBe(true);
  });

  it("strongestScope returns the broadest grant", () => {
    expect(strongestScope([DataScope.SELF, DataScope.TEAM])).toBe(DataScope.TEAM);
    expect(strongestScope([DataScope.DEPARTMENT, DataScope.ALL])).toBe(DataScope.ALL);
    expect(strongestScope([])).toBe(DataScope.SELF);
  });
});

describe("isPermissionCode", () => {
  it("recognises catalog codes", () => {
    expect(isPermissionCode("system.users.read")).toBe(true);
  });

  it("rejects unknown codes", () => {
    expect(isPermissionCode("system.users.hack")).toBe(false);
  });
});
