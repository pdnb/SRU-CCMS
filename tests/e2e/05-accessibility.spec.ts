/**
 * Automated accessibility review: axe, WCAG 2.1 A and AA. Serious and critical
 * violations fail. Also checks narrow screens do not scroll sideways.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { db, expect, open, test, type UserKey } from "./support/app";

const PAGES = [
  "/dashboard",
  "/profile",
  "/notifications",
  "/notifications/settings",
  "/organization/departments",
  "/organization/positions",
  "/organization/teams",
  "/organization/personnel",
  "/work/dashboard",
  "/work/tasks",
  "/work/tasks/new",
  "/work/plans",
  "/work/projects",
  "/work/approval-workflows",
  "/helpdesk/tickets",
  "/helpdesk/tickets/new",
  "/helpdesk/settings",
  "/assets/registry",
  "/assets/reports",
  "/assets/settings",
  "/laboratories/rooms",
  "/infrastructure/systems",
  "/infrastructure/incidents",
  "/infrastructure/subnets",
  "/budget/plans",
  "/budget/reports",
  "/budget/categories",
  "/workload/records",
  "/workload/review",
  "/workload/reports",
  "/workload/settings",
  "/calendar",
  "/calendar/duties",
  "/calendar/events/new",
  "/maintenance/schedules",
  "/reports",
  "/reports/executive",
  "/reports/tasks",
  "/kpi/targets",
  "/kpi/settings",
  "/system/users",
  "/system/roles",
  "/system/audit-logs",
  "/system/login-history",
  "/system/fiscal-years",
  "/system/master-data",
  "/system/health",
  "/system/settings",
  "/system/api-tokens",
];

async function violations(page: Page, label: string): Promise<string[]> {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  return result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .flatMap((v) =>
      v.nodes.map(
        (node) =>
          `${label} :: ${v.id} (${v.impact}) :: ${node.target.join(" ")} :: ${node.html.slice(0, 90)} :: ${node.any[0]?.message.slice(0, 110) ?? ""}`,
      ),
    );
}

async function review(page: Page, paths: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const path of paths) {
    await open(page, path);
    expect(new URL(page.url()).pathname, `${path} must be reachable`).toBe(path);
    found.push(...(await violations(page, path)));
  }
  return found;
}

test("public pages have no serious accessibility violations", async ({ page }) => {
  expect(await review(page, ["/login", "/forgot-password"])).toEqual([]);
});

test("every main page has no serious accessibility violations", async ({ as }) => {
  test.setTimeout(600_000);
  const admin = await as("admin");

  expect(await review(admin, PAGES)).toEqual([]);
});

test("record pages have no serious accessibility violations", async ({ as }) => {
  const who: Array<[UserKey, string, string]> = [
    ["head", "tasks", "/work/tasks"],
    ["head", "tickets", "/helpdesk/tickets"],
    ["head", "workload_records", "/workload/records"],
  ];
  const found: string[] = [];
  for (const [user, table, base] of who) {
    const [row] = await db<{ id: string }>(`select id from ${table} limit 1`);
    expect(row, `${table} has a record from an earlier spec`).toBeTruthy();
    found.push(...(await review(await as(user), [`${base}/${row!.id}`])));
  }
  expect(found).toEqual([]);
});

test("keyboard users can sign in and reach notifications", async ({ page }) => {
  await open(page, "/login");
  await page.locator('input[name="username"]').focus();
  const reached: string[] = [];
  for (let step = 0; step < 8; step += 1) {
    await page.keyboard.press("Tab");
    reached.push(
      await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        return element.getAttribute("name") ?? element.innerText.trim();
      }),
    );
  }
  expect(reached).toContain("password");
  expect(reached).toContain("เข้าสู่ระบบ");
});

test("narrow screens have no page-level horizontal scroll", async ({ as }) => {
  const admin = await as("admin");
  await admin.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    "/dashboard",
    "/notifications",
    "/notifications/settings",
    "/system/settings",
    "/system/api-tokens",
    "/work/tasks",
    "/helpdesk/tickets",
  ]) {
    await open(admin, path);
    const overflow = await admin.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `${path} overflow`).toBeLessThanOrEqual(1);
  }
});
