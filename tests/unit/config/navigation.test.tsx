// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { getPageLabel, navigation, visibleNavigation } from "@/config/navigation";

describe("navigation", () => {
  it("hides permission-gated items the user cannot access", () => {
    const visible = visibleNavigation(["dashboard.view"]);

    const items = visible.flatMap((group) => group.items);
    expect(items.some((item) => item.key === "users")).toBe(false);
    expect(items.some((item) => item.key === "dashboard")).toBe(true);
  });

  it("shows admin items to a super admin", () => {
    const visible = visibleNavigation(["*"]);
    const keys = visible.flatMap((group) => group.items).map((item) => item.key);

    expect(keys).toContain("users");
    expect(keys).toContain("roles");
    expect(keys).toContain("audit-logs");
    expect(keys).toContain("login-history");
  });

  it("keeps a group when it still contains permission-free (future) items", () => {
    const visible = visibleNavigation(["dashboard.view"]);
    const systemGroup = visible.find((group) => group.key === "system");

    // The admin "system" group survives because of the future "settings" item,
    // which has no permission gate and is shown disabled.
    expect(systemGroup).toBeDefined();
    expect(systemGroup!.items.every((item) => !item.enabled)).toBe(true);
  });

  it("keeps disabled future-phase items visible regardless of permissions", () => {
    const visible = visibleNavigation(["dashboard.view"]);
    const keys = visible.flatMap((group) => group.items).map((item) => item.key);

    // Future modules have no permission gate, so they remain visible as disabled.
    expect(keys).toContain("budget");
    expect(
      navigation.flatMap((group) => group.items).find((i) => i.key === "budget")?.enabled,
    ).toBe(false);
  });
});

describe("work management menu", () => {
  const items = () => navigation.flatMap((group) => group.items);

  it.each([
    ["work-dashboard", "/work/dashboard", "work.tasks.read"],
    ["tasks", "/work/tasks", "work.tasks.read"],
    ["work-plans", "/work/plans", "work.plans.read"],
    ["projects", "/work/projects", "work.projects.read"],
    ["approval-workflows", "/work/approval-workflows", "work.workflows.manage"],
  ])("enables %s behind its permission", (key, href, permission) => {
    expect(items().find((item) => item.key === key)).toMatchObject({
      href,
      permission,
      enabled: true,
      phase: 4,
    });
  });

  it("hides the work menu from users without work permissions", () => {
    const keys = visibleNavigation(["dashboard.view"])
      .flatMap((group) => group.items)
      .map((item) => item.key);

    expect(keys).not.toContain("tasks");
    expect(keys).not.toContain("projects");
  });
});

describe("IT service menu", () => {
  const items = () => navigation.flatMap((group) => group.items);
  const keysFor = (permissions: string[]) =>
    visibleNavigation(permissions)
      .flatMap((group) => group.items)
      .map((item) => item.key);

  it.each([
    ["helpdesk", "/helpdesk/tickets"],
    ["helpdesk-settings", "/helpdesk/settings"],
    ["assets", "/assets/registry"],
    ["asset-reports", "/assets/reports"],
    ["asset-settings", "/assets/settings"],
    ["laboratories", "/laboratories/rooms"],
    ["infrastructure", "/infrastructure/systems"],
    ["incidents", "/infrastructure/incidents"],
    ["subnets", "/infrastructure/subnets"],
  ])("enables %s", (key, href) => {
    expect(items().find((item) => item.key === key)).toMatchObject({
      href,
      enabled: true,
      phase: 5,
    });
  });

  it.each([["helpdesk.tickets.create"], ["helpdesk.tickets.read"]])(
    "shows the helpdesk to a user with only %s",
    (permission) => {
      expect(keysFor([permission])).toContain("helpdesk");
    },
  );

  it("shows a service user nothing but the helpdesk among the IT services", () => {
    const keys = keysFor(["dashboard.view", "helpdesk.tickets.create"]);

    expect(keys).toContain("helpdesk");
    for (const hidden of ["helpdesk-settings", "assets", "laboratories", "infrastructure"]) {
      expect(keys).not.toContain(hidden);
    }
  });
});

describe("getPageLabel", () => {
  it("names the profile page, which has no menu entry", () => {
    expect(getPageLabel("/profile")).toBe("ข้อมูลส่วนตัว");
  });
});
