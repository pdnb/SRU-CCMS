import { describe, expect, it } from "vitest";
import { requiredPagePermission } from "@/config/route-permissions";

describe("requiredPagePermission", () => {
  it.each([
    ["/organization/departments", "organization.departments.read"],
    ["/organization/departments/new", "organization.departments.create"],
    ["/organization/positions/abc", "organization.positions.read"],
    ["/organization/positions/new", "organization.positions.create"],
    ["/organization/teams", "organization.teams.read"],
    ["/organization/teams/new", "organization.teams.create"],
    ["/organization/personnel/abc", "organization.personnel.read"],
    ["/organization/personnel/new", "organization.personnel.create"],
    ["/system/fiscal-years", "system.fiscal_years.read"],
    ["/system/master-data", "system.master_data.read"],
    ["/system/users", "system.users.read"],
    ["/dashboard", "dashboard.view"],
    ["/work/dashboard", "work.tasks.read"],
    ["/work/tasks", "work.tasks.read"],
    ["/work/tasks/abc", "work.tasks.read"],
    ["/work/tasks/new", "work.tasks.create"],
    ["/work/plans/abc", "work.plans.read"],
    ["/work/plans/new", "work.plans.manage"],
    ["/work/projects", "work.projects.read"],
    ["/work/projects/new", "work.projects.manage"],
    ["/work/approval-workflows", "work.workflows.manage"],
    ["/work/approval-workflows/abc", "work.workflows.manage"],
    ["/helpdesk/tickets/new", "helpdesk.tickets.create"],
    ["/helpdesk/tickets", ["helpdesk.tickets.create", "helpdesk.tickets.read"]],
    ["/helpdesk/tickets/abc", ["helpdesk.tickets.create", "helpdesk.tickets.read"]],
    ["/helpdesk/settings", "helpdesk.config.manage"],
    ["/assets/registry", "assets.registry.read"],
    ["/assets/registry/new", "assets.registry.manage"],
    ["/assets/registry/abc", "assets.registry.read"],
    ["/assets/reports", "assets.registry.read"],
    ["/assets/settings", "assets.reference.manage"],
    ["/laboratories/rooms/abc", "labs.rooms.read"],
    ["/laboratories/rooms/new", "labs.rooms.manage"],
    ["/infrastructure/systems", "infrastructure.systems.read"],
    ["/infrastructure/systems/new", "infrastructure.systems.manage"],
    ["/infrastructure/subnets/new", "infrastructure.systems.manage"],
    ["/infrastructure/subnets/abc", "infrastructure.systems.read"],
    ["/infrastructure/incidents", "infrastructure.systems.read"],
    ["/infrastructure/incidents/new", "infrastructure.incidents.report"],
  ])("protects %s", (path, permission) => {
    expect(requiredPagePermission(path)).toEqual(permission);
  });

  it("leaves the profile page to the session check only", () => {
    expect(requiredPagePermission("/profile")).toBeUndefined();
  });
});
