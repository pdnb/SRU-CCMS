import { describe, expect, it } from "vitest";
import { navigation, visibleNavigation } from "@/config/navigation";
import { requiredPagePermission } from "@/config/route-permissions";
import { ALL_PERMISSION_CODES } from "@/modules/identity/permissions";
import { SYSTEM_ROLES } from "@/modules/identity/roles";

const PHASE8 = ["system.settings.manage", "system.api_tokens.manage"];

describe("Phase 8 permissions", () => {
  it("adds them to the catalog and gives them to the super administrator only", () => {
    expect(ALL_PERMISSION_CODES).toEqual(expect.arrayContaining(PHASE8));
    expect(ALL_PERMISSION_CODES).toHaveLength(91);
    for (const role of SYSTEM_ROLES) {
      const held = role.permissions.filter((code) => PHASE8.includes(code));
      expect(held, role.code).toHaveLength(role.code === "SUPER_ADMIN" ? 2 : 0);
    }
  });

  it.each([
    ["/system/settings", "system.settings.manage"],
    ["/system/api-tokens", "system.api_tokens.manage"],
  ])("guards %s with %s", (path, permission) => {
    expect(requiredPagePermission(path)).toBe(permission);
  });

  it("lets every signed-in user reach their own notifications", () => {
    expect(requiredPagePermission("/notifications")).toBeFalsy();
    expect(requiredPagePermission("/notifications/settings")).toBeFalsy();
  });

  it("opens the settings menu only to those who hold the permission", () => {
    const keys = (permissions: string[]) =>
      visibleNavigation(permissions).flatMap((group) => group.items.map((item) => item.key));

    expect(keys(["system.settings.manage"])).toContain("settings");
    expect(keys(["system.api_tokens.manage"])).toContain("api-tokens");
    expect(keys(["dashboard.view"])).not.toContain("settings");
    expect(keys(["dashboard.view"])).not.toContain("api-tokens");
  });

  it("has no unfinished module left in the menu", () => {
    expect(navigation.flatMap((group) => group.items).filter((item) => !item.enabled)).toEqual([]);
  });
});
