// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { FilterBar, FilterInput, FilterSelect } from "@/components/common/ListFilterForm";
import { RecordTable } from "@/components/common/RecordTable";

// Browser APIs that Ant Design's table reads and jsdom does not have.
beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }));
});

describe("list page controls", () => {
  it("submits filters by GET and offers a way back to the unfiltered list", () => {
    render(
      <FilterBar action="/system/users">
        <FilterInput name="q" label="ค้นหา" value="สมชาย" />
        <FilterSelect
          name="status"
          label="สถานะ"
          value="ACTIVE"
          options={[
            { value: "ALL", label: "ทั้งหมด" },
            { value: "ACTIVE", label: "ใช้งาน" },
          ]}
        />
      </FilterBar>,
    );

    expect(screen.getByLabelText("ค้นหา")).toHaveValue("สมชาย");
    expect(screen.getByLabelText("สถานะ")).toHaveValue("ACTIVE");
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "ค้นหา" });
    expect(submit.form).toHaveAttribute("method", "get");
    expect(screen.getByRole("link", { name: "ล้างตัวกรอง" })).toHaveAttribute(
      "href",
      "/system/users",
    );
  });

  it("lets the keyboard scroll a table that is wider than the screen", () => {
    render(
      <RecordTable
        columns={[{ title: "ชื่อ", dataIndex: "name" }]}
        dataSource={[{ id: "1", name: "ก" }]}
      />,
    );

    expect(screen.getByRole("group", { name: /เลื่อนแนวนอนได้/ })).toHaveAttribute("tabindex", "0");
  });
});
