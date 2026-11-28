import { describe, expect, it } from "vitest";
import { isPermissionCode } from "@/modules/identity/permissions";
import { getSystemRole } from "@/modules/identity/roles";

const workPermissions = (role: string) =>
  getSystemRole(role)!
    .permissions.filter((code) => code.startsWith("work."))
    .sort();

describe("work management permissions", () => {
  it.each([
    "work.plans.read",
    "work.plans.manage",
    "work.projects.read",
    "work.projects.manage",
    "work.tasks.read",
    "work.tasks.create",
    "work.tasks.update",
    "work.tasks.assign",
    "work.tasks.report",
    "work.tasks.comment",
    "work.tasks.review",
    "work.workflows.manage",
  ])("registers %s", (code) => {
    expect(isPermissionCode(code)).toBe(true);
  });

  it("lets staff work on tasks but never create, assign or approve them", () => {
    expect(workPermissions("STAFF")).toEqual([
      "work.plans.read",
      "work.projects.read",
      "work.tasks.comment",
      "work.tasks.read",
      "work.tasks.report",
    ]);
  });

  it("gives auditors read access only", () => {
    expect(workPermissions("AUDITOR")).toEqual([
      "work.plans.read",
      "work.projects.read",
      "work.tasks.read",
    ]);
  });

  it.each(["DIRECTOR", "DEPUTY_DIRECTOR", "DEPARTMENT_HEAD", "TEAM_LEADER"])(
    "lets %s assign and review work but not configure approval workflows",
    (role) => {
      expect(workPermissions(role)).toEqual(
        expect.arrayContaining(["work.tasks.assign", "work.tasks.review"]),
      );
      expect(workPermissions(role)).not.toContain("work.workflows.manage");
    },
  );

  it("keeps team leaders out of plan and project administration", () => {
    expect(workPermissions("TEAM_LEADER")).not.toContain("work.plans.manage");
    expect(workPermissions("TEAM_LEADER")).not.toContain("work.projects.manage");
  });

  it("gives external service users no work access", () => {
    expect(workPermissions("SERVICE_USER")).toEqual([]);
  });
});
