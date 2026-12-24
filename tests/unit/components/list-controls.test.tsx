// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Fragment, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FilterBar, FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { PaginationLinks } from "@/components/common/Pagination";
import { RecordTable } from "@/components/common/RecordTable";
import { choose, renderApp } from "../helpers/render";

const nav = vi.hoisted(() => ({ push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push }),
  usePathname: () => "/system/users",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const STATUS = [
  { value: "ALL", label: "ทั้งหมด" },
  { value: "ACTIVE", label: "ใช้งาน" },
];
const filter = (name: string, label: string, value = "ALL") => (
  <FilterSelect key={name} name={name} label={label} value={value} options={STATUS} />
);
const list = (extra: ReactNode[] = []) => (
  <ListFilterForm
    action="/system/users"
    search="สมชาย"
    sort="name"
    order="asc"
    sortOptions={[{ value: "name", label: "ชื่อ" }]}
  >
    {filter("status", "สถานะ", "ACTIVE")}
    {extra}
  </ListFilterForm>
);
const submitted = () => {
  const form = screen.getByRole<HTMLButtonElement>("button", { name: "ค้นหา" }).form!;
  return Object.fromEntries(new FormData(form).entries());
};

beforeEach(() => {
  nav.push.mockClear();
  nav.search = "";
});

describe("list page filters", () => {
  it("submits every filter by GET, including the hidden ones", async () => {
    renderApp(list([filter("a", "ก"), filter("b", "ข"), filter("c", "ค")]));
    await choose("ก", "ใช้งาน");

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "ค้นหา" }).form).toHaveAttribute(
      "method",
      "get",
    );
    expect(submitted()).toEqual({
      q: "สมชาย",
      status: "ACTIVE",
      a: "ACTIVE",
      b: "ALL",
      c: "ALL",
      sort: "name",
      order: "asc",
    });
    expect(screen.getByRole("link", { name: "ล้างตัวกรอง" })).toHaveAttribute(
      "href",
      "/system/users",
    );
  });

  it("keeps extra filters closed unless one of them is in use", () => {
    const { unmount } = renderApp(list([filter("a", "ก"), filter("b", "ข"), filter("c", "ค")]));
    const toggle = () => screen.getByRole("button", { name: "ตัวกรองเพิ่มเติม" });
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    unmount();

    renderApp(list([filter("a", "ก"), filter("b", "ข"), filter("c", "ค", "ACTIVE")]));
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
  });

  it("sees filters grouped in a fragment", () => {
    renderApp(
      list([
        <Fragment key="g">
          {filter("a", "ก", "ACTIVE")}
          {filter("b", "ข")}
        </Fragment>,
      ]),
    );

    expect(submitted()).toMatchObject({ a: "ACTIVE", b: "ALL" });
    expect(screen.getByRole("link", { name: "เอาตัวกรอง ก ออก" })).toBeInTheDocument();
  });

  it("offers to remove one filter and keeps the others", () => {
    renderApp(list());

    const remove = screen.getByRole("link", { name: "เอาตัวกรอง สถานะ ออก" });
    const url = new URL(remove.getAttribute("href")!, "http://x");
    expect(url.pathname).toBe("/system/users");
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: "สมชาย", status: "ALL" });
  });

  it("shows no removable filters on a plain filter bar", () => {
    renderApp(<FilterBar action="/reports">{filter("status", "สถานะ", "ACTIVE")}</FilterBar>);

    expect(screen.queryByRole("group", { name: "ตัวกรองที่ใช้อยู่" })).toBeNull();
  });
});

describe("list page table", () => {
  const table = (sort = { by: "name", order: "asc" as const }) => (
    <RecordTable
      columns={[
        { title: "ชื่อ", key: "name", dataIndex: "name" },
        { title: "รหัส", key: "code", dataIndex: "code" },
      ]}
      dataSource={[{ id: "1", name: "ก", code: "A" }]}
      sort={sort}
      sortable={{ name: "name", code: "code" }}
    />
  );

  it("lets the keyboard scroll a table that is wider than the screen", () => {
    renderApp(table());

    expect(screen.getByRole("group", { name: /เลื่อนแนวนอนได้/ })).toHaveAttribute("tabindex", "0");
  });

  it("sorts on the server, keeping filters and returning to the first page", async () => {
    nav.search = "status=ACTIVE&page=4";
    renderApp(table());
    await userEvent.click(screen.getByRole("columnheader", { name: /รหัส/ }));

    expect(nav.push).toHaveBeenCalledWith("/system/users?status=ACTIVE&sort=code&order=asc", {
      scroll: false,
    });
  });

  it("reverses the sorted column", async () => {
    renderApp(table());
    await userEvent.click(screen.getByRole("columnheader", { name: /ชื่อ/ }));

    expect(nav.push).toHaveBeenCalledWith("/system/users?sort=name&order=desc", { scroll: false });
  });
});

describe("pagination", () => {
  const pages = (page: number) => (
    <PaginationLinks
      page={page}
      totalPages={3}
      buildHref={(target) => `/system/users?status=ACTIVE&page=${target}`}
    />
  );

  it("links to each page with the active filters", async () => {
    renderApp(pages(1));

    const second = screen.getByRole("link", { name: "หน้า 2" });
    expect(second).toHaveAttribute("href", "/system/users?status=ACTIVE&page=2");
    expect(screen.getByRole("button", { name: "ก่อนหน้า" })).toBeDisabled();
    await userEvent.click(second);
    expect(nav.push).toHaveBeenCalledTimes(1);
    expect(nav.push).toHaveBeenCalledWith("/system/users?status=ACTIVE&page=2");
  });

  it("is absent when everything fits on one page", () => {
    renderApp(<PaginationLinks page={1} totalPages={1} buildHref={() => "/x"} />);

    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
