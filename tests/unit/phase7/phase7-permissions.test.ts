import { describe, expect, it } from "vitest";
import { navigation, visibleNavigation } from "@/config/navigation";
import { requiredPagePermission } from "@/config/route-permissions";
import { ALL_PERMISSION_CODES } from "@/modules/identity/permissions";
import { getSystemRole } from "@/modules/identity/roles";

const PHASE7 = [
  "calendar.events.read",
  "calendar.events.manage",
  "calendar.duties.manage",
  "maintenance.schedules.read",
  "maintenance.schedules.manage",
  "maintenance.schedules.perform",
  "kpi.config.manage",
  "kpi.targets.manage",
  "kpi.results.record",
  "kpi.results.confirm",
  "kpi.reports.read",
  "reports.executive.view",
  "reports.operational.view",
  "reports.export",
];

const phase7Of = (role: string) =>
  getSystemRole(role)!
    .permissions.filter((code) => /^(calendar|maintenance|kpi|reports)\./.test(code))
    .sort();

describe("Phase 7 permissions", () => {
  it("adds the calendar, maintenance, KPI and report permissions to the catalog", () => {
    expect(ALL_PERMISSION_CODES).toEqual(expect.arrayContaining(PHASE7));
  });

  it("gives the super administrator all of them", () => {
    expect(phase7Of("SUPER_ADMIN")).toEqual([...PHASE7].sort());
  });

  it.each(["DIRECTOR", "DEPUTY_DIRECTOR", "DEPARTMENT_HEAD"])(
    "gives %s everything except the central KPI settings",
    (role) => {
      expect(phase7Of(role)).toEqual(PHASE7.filter((code) => code !== "kpi.config.manage").sort());
    },
  );

  it("lets team leaders roster their team and run operational reports", () => {
    expect(phase7Of("TEAM_LEADER")).toEqual([
      "calendar.duties.manage",
      "calendar.events.read",
      "kpi.reports.read",
      "maintenance.schedules.perform",
      "maintenance.schedules.read",
      "reports.export",
      "reports.operational.view",
    ]);
  });

  it("gives STAFF the calendar and their own maintenance work only", () => {
    expect(phase7Of("STAFF")).toEqual([
      "calendar.events.read",
      "maintenance.schedules.perform",
      "maintenance.schedules.read",
    ]);
  });

  it("keeps auditors read only", () => {
    expect(phase7Of("AUDITOR")).toEqual([
      "calendar.events.read",
      "kpi.reports.read",
      "maintenance.schedules.read",
      "reports.executive.view",
      "reports.export",
      "reports.operational.view",
    ]);
  });

  it("gives service users nothing", () => {
    expect(phase7Of("SERVICE_USER")).toEqual([]);
  });
});

describe("Phase 7 pages", () => {
  it.each([
    ["/calendar", "calendar.events.read"],
    ["/calendar/events/0192", "calendar.events.read"],
    ["/calendar/events/new", "calendar.events.manage"],
    ["/calendar/duties", "calendar.events.read"],
    ["/calendar/duties/new", "calendar.duties.manage"],
    ["/maintenance/schedules", "maintenance.schedules.read"],
    ["/maintenance/schedules/0192", "maintenance.schedules.read"],
    ["/maintenance/schedules/new", "maintenance.schedules.manage"],
    ["/kpi/targets", "kpi.reports.read"],
    ["/kpi/targets/0192", "kpi.reports.read"],
    ["/kpi/targets/new", "kpi.targets.manage"],
    ["/kpi/settings", "kpi.config.manage"],
    ["/reports/executive", "reports.executive.view"],
  ])("protects %s with %s", (path, permission) => {
    expect(requiredPagePermission(path)).toBe(permission);
  });

  it.each(["/reports", "/reports/tasks"])(
    "opens %s to anyone who may run operational or KPI reports",
    (path) => {
      expect(requiredPagePermission(path)).toEqual([
        "reports.operational.view",
        "kpi.reports.read",
      ]);
    },
  );

  it.each([
    ["calendar", "/calendar", "calendar.events.read"],
    ["duties", "/calendar/duties", "calendar.events.read"],
    ["maintenance-schedules", "/maintenance/schedules", "maintenance.schedules.read"],
    ["executive", "/reports/executive", "reports.executive.view"],
    ["kpi", "/kpi/targets", "kpi.reports.read"],
    ["kpi-settings", "/kpi/settings", "kpi.config.manage"],
  ])("enables the %s menu", (key, href, permission) => {
    expect(
      navigation.flatMap((group) => group.items).find((item) => item.key === key),
    ).toMatchObject({ href, permission, enabled: true, phase: 7 });
  });

  it("shows staff the calendar but no KPI or report menus", () => {
    const keys = visibleNavigation(getSystemRole("STAFF")!.permissions)
      .flatMap((group) => group.items)
      .map((item) => item.key);

    expect(keys).toEqual(expect.arrayContaining(["calendar", "maintenance-schedules"]));
    for (const hidden of ["executive", "kpi", "kpi-settings", "reports"]) {
      expect(keys).not.toContain(hidden);
    }
  });
});
