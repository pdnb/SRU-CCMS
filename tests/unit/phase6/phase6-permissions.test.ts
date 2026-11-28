import { describe, expect, it } from "vitest";
import { navigation, visibleNavigation } from "@/config/navigation";
import { requiredPagePermission } from "@/config/route-permissions";
import { ALL_PERMISSION_CODES } from "@/modules/identity/permissions";
import { getSystemRole } from "@/modules/identity/roles";

const PHASE6 = [
  "budget.plans.read",
  "budget.plans.manage",
  "budget.expenditures.record",
  "budget.categories.manage",
  "workload.records.record",
  "workload.records.read",
  "workload.records.verify",
  "workload.config.manage",
];

const phase6Of = (role: string) =>
  getSystemRole(role)!
    .permissions.filter((code) => /^(budget|workload)\./.test(code))
    .sort();

describe("Phase 6 permissions", () => {
  it("adds the budget and workload permissions to the catalog", () => {
    expect(ALL_PERMISSION_CODES).toEqual(expect.arrayContaining(PHASE6));
  });

  it("gives STAFF only the right to record their own workload", () => {
    expect(phase6Of("STAFF")).toEqual(["workload.records.record"]);
  });

  it("gives service users nothing", () => {
    expect(phase6Of("SERVICE_USER")).toEqual([]);
  });

  it("keeps auditors read only", () => {
    expect(phase6Of("AUDITOR")).toEqual(["budget.plans.read", "workload.records.read"]);
  });

  it("lets team leaders verify workload but not touch budgets", () => {
    expect(phase6Of("TEAM_LEADER")).toEqual([
      "workload.records.read",
      "workload.records.record",
      "workload.records.verify",
    ]);
  });

  it.each(["DIRECTOR", "DEPUTY_DIRECTOR", "DEPARTMENT_HEAD"])(
    "lets %s run budgets and verify workload but not change central settings",
    (role) => {
      expect(phase6Of(role)).toEqual(
        PHASE6.filter((code) => !/(categories|config)\.manage$/.test(code)).sort(),
      );
    },
  );
});

describe("Phase 6 pages", () => {
  it.each([
    ["/budget/plans", "budget.plans.read"],
    ["/budget/plans/0192", "budget.plans.read"],
    ["/budget/plans/new", "budget.plans.manage"],
    ["/budget/reports", "budget.plans.read"],
    ["/budget/categories", "budget.categories.manage"],
    ["/workload/records/new", "workload.records.record"],
    ["/workload/review", "workload.records.verify"],
    ["/workload/settings", "workload.config.manage"],
  ])("protects %s with %s", (path, permission) => {
    expect(requiredPagePermission(path)).toBe(permission);
  });

  it.each(["/workload/records", "/workload/records/0192", "/workload/reports"])(
    "opens %s to anyone who records, reads or verifies",
    (path) => {
      expect(requiredPagePermission(path)).toEqual([
        "workload.records.record",
        "workload.records.read",
        "workload.records.verify",
      ]);
    },
  );

  it.each([
    ["budget", "/budget/plans", "budget.plans.read"],
    ["budget-reports", "/budget/reports", "budget.plans.read"],
    ["budget-categories", "/budget/categories", "budget.categories.manage"],
    ["workload-review", "/workload/review", "workload.records.verify"],
    ["workload-settings", "/workload/settings", "workload.config.manage"],
  ])("enables the %s menu", (key, href, permission) => {
    expect(
      navigation.flatMap((group) => group.items).find((item) => item.key === key),
    ).toMatchObject({ href, permission, enabled: true, phase: 6 });
  });

  it("shows staff the workload pages and no budget menu", () => {
    const keys = visibleNavigation(getSystemRole("STAFF")!.permissions)
      .flatMap((group) => group.items)
      .map((item) => item.key);

    expect(keys).toEqual(expect.arrayContaining(["workload", "workload-reports"]));
    expect(keys).not.toContain("budget");
    expect(keys).not.toContain("workload-review");
    expect(keys).not.toContain("workload-settings");
  });
});
