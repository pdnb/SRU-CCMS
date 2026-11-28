import { describe, expect, it } from "vitest";
import { isPermissionCode } from "@/modules/identity/permissions";
import { getSystemRole } from "@/modules/identity/roles";

const servicePermissions = (role: string) =>
  getSystemRole(role)!
    .permissions.filter((code) => /^(helpdesk|assets|labs|infrastructure)\./.test(code))
    .sort();

const ALL = [
  "helpdesk.tickets.create",
  "helpdesk.tickets.read",
  "helpdesk.tickets.work",
  "helpdesk.tickets.manage",
  "helpdesk.config.manage",
  "assets.registry.read",
  "assets.registry.manage",
  "assets.registry.transfer",
  "assets.maintenance.manage",
  "assets.reference.manage",
  "labs.rooms.read",
  "labs.rooms.manage",
  "labs.rooms.inspect",
  "infrastructure.systems.read",
  "infrastructure.systems.manage",
  "infrastructure.incidents.report",
  "infrastructure.incidents.manage",
];

const CONFIGURATION = ["helpdesk.config.manage", "assets.reference.manage"];

describe("Phase 5 permissions", () => {
  it.each(ALL)("registers %s", (code) => {
    expect(isPermissionCode(code)).toBe(true);
  });

  it("gives the super administrator all of them", () => {
    expect(servicePermissions("SUPER_ADMIN")).toEqual([...ALL].sort());
  });

  it.each(["DIRECTOR", "DEPUTY_DIRECTOR", "DEPARTMENT_HEAD"])(
    "lets %s run the services but not change central configuration",
    (role) => {
      expect(servicePermissions(role)).toEqual(
        ALL.filter((code) => !CONFIGURATION.includes(code)).sort(),
      );
    },
  );

  it("lets team leaders run a service desk without administering the registries", () => {
    expect(servicePermissions("TEAM_LEADER")).toEqual([
      "assets.registry.read",
      "helpdesk.tickets.create",
      "helpdesk.tickets.manage",
      "helpdesk.tickets.read",
      "helpdesk.tickets.work",
      "infrastructure.incidents.report",
      "infrastructure.systems.read",
      "labs.rooms.inspect",
      "labs.rooms.read",
    ]);
  });

  it("lets staff handle assigned work, inspect rooms and report incidents", () => {
    expect(servicePermissions("STAFF")).toEqual([
      "assets.registry.read",
      "helpdesk.tickets.create",
      "helpdesk.tickets.read",
      "helpdesk.tickets.work",
      "infrastructure.incidents.report",
      "infrastructure.systems.read",
      "labs.rooms.inspect",
      "labs.rooms.read",
    ]);
  });

  it("gives auditors read access only", () => {
    expect(servicePermissions("AUDITOR")).toEqual([
      "assets.registry.read",
      "helpdesk.tickets.read",
      "infrastructure.systems.read",
      "labs.rooms.read",
    ]);
  });

  it("limits service users to filing and following their own tickets", () => {
    expect(servicePermissions("SERVICE_USER")).toEqual(["helpdesk.tickets.create"]);
  });
});
