// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RibbonBar } from "@/components/layout/RibbonBar";
import { visibleNavigation } from "@/config/navigation";
import { renderApp } from "../helpers/render";

const route = vi.hoisted(() => ({ pathname: "/work/tasks/123" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));

const groups = visibleNavigation(["*"]);
/** A focused tab also holds Ant Design's own announcement, which CSS hides. */
const tab = (name: string) => screen.getByRole("tab", { name: new RegExp(`${name}$`) });
const link = (name: string) => screen.queryByRole("link", { name });

beforeEach(() => {
  route.pathname = "/work/tasks/123";
  window.localStorage.clear();
});

describe("RibbonBar", () => {
  it("opens the tab of the current page and marks that page", () => {
    renderApp(<RibbonBar groups={groups} />);

    expect(tab("การบริหารงาน").getAttribute("aria-selected")).toBe("true");
    expect(link("งานและภารกิจ")?.getAttribute("aria-current")).toBe("page");
    expect(link("โครงการ")?.getAttribute("aria-current")).toBeNull();
  });

  it("falls back to the first tab on a page outside the menu", () => {
    route.pathname = "/profile";
    renderApp(<RibbonBar groups={groups} />);

    expect(tab("ภาพรวม").getAttribute("aria-selected")).toBe("true");
  });

  it("switches panels on click without navigating", () => {
    renderApp(<RibbonBar groups={groups} />);
    fireEvent.click(tab("บริการไอที"));

    expect(link("ทะเบียนทรัพย์สินไอที")?.getAttribute("href")).toBe("/assets/registry");
    expect(link("โครงการ")).toBeNull();
  });

  it("returns to the current page's tab after navigating", () => {
    const view = renderApp(<RibbonBar groups={groups} />);
    fireEvent.click(tab("บริการไอที"));
    route.pathname = "/calendar";
    view.rerender(<RibbonBar groups={groups} />);

    expect(tab("ปฏิทินและบำรุงรักษา").getAttribute("aria-selected")).toBe("true");
  });

  it("moves between tabs with the arrow, Home and End keys", () => {
    renderApp(<RibbonBar groups={groups} />);
    fireEvent.keyDown(tab("การบริหารงาน"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(tab("บริการไอที"));

    fireEvent.keyDown(tab("บริการไอที"), { key: "End" });
    expect(document.activeElement).toBe(tab("ผู้ดูแลระบบ"));

    fireEvent.keyDown(tab("ผู้ดูแลระบบ"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(tab("ภาพรวม"));
    expect(tab("ภาพรวม").getAttribute("tabindex")).toBe("0");
    expect(tab("การบริหารงาน").getAttribute("tabindex")).toBe("-1");
  });

  it("collapses, remembers it, and peeks a panel until Escape", () => {
    const view = renderApp(<RibbonBar groups={groups} />);
    fireEvent.click(screen.getByRole("button", { name: "ย่อริบบอน" }));
    expect(link("โครงการ")).toBeNull();
    view.unmount();

    renderApp(<RibbonBar groups={groups} />);
    expect(link("โครงการ")).toBeNull();

    fireEvent.click(tab("การบริหารงาน"));
    expect(link("โครงการ")).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(link("โครงการ")).toBeNull();

    fireEvent.click(tab("การบริหารงาน"));
    fireEvent.pointerDown(document.body);
    expect(link("โครงการ")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "แสดงริบบอน" }));
    expect(link("โครงการ")).not.toBeNull();
  });
});
