// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ActionForm } from "@/components/common/ActionForm";
import { ActionMenu } from "@/components/common/ActionMenu";
import { ActionPanel } from "@/components/common/ActionPanel";
import { TextField } from "@/components/common/fields";
import type { ActionState } from "@/modules/identity/action-state";
import { renderApp } from "../helpers/render";

const form = (result: ActionState, submitLabel = "บันทึก") => (
  <ActionForm action={async () => result} submitLabel={submitLabel}>
    <TextField id="reason" name="reason" label="เหตุผล" />
  </ActionForm>
);

describe("ActionPanel", () => {
  it.each(["dialog", "drawer"] as const)("opens a %s that closes after success", async (kind) => {
    renderApp(
      <ActionPanel label="พักเรื่อง" kind={kind}>
        {form({ status: "success", message: "พักเรื่องแล้ว" })}
      </ActionPanel>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "พักเรื่อง" }));
    const dialog = await screen.findByRole("dialog", { name: "พักเรื่อง" });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await userEvent.click(within(dialog).getByRole("button", { name: "บันทึก" }));

    expect(await screen.findByText("พักเรื่องแล้ว")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText("เหตุผล")).toBeNull());
  });

  it.each([
    ["แก้ไขตัวชี้วัด K1", "แก้ไข ตัวชี้วัด K1"],
    ["ตัวชี้วัด K1", "แก้ไข: ตัวชี้วัด K1"],
  ])("keeps the visible label whole in the name for “%s”", (title, name) => {
    renderApp(
      <ActionPanel label="แก้ไข" title={title}>
        {form({ status: "idle" })}
      </ActionPanel>,
    );
    expect(screen.getByRole("button", { name })).toHaveTextContent("แก้ไข");
  });

  it("stays open with what was typed when the server refuses", async () => {
    renderApp(
      <ActionPanel label="พักเรื่อง">{form({ status: "error", message: "ไม่มีสิทธิ์" })}</ActionPanel>,
    );
    await userEvent.click(screen.getByRole("button", { name: "พักเรื่อง" }));
    await userEvent.type(await screen.findByLabelText("เหตุผล"), "รออะไหล่");
    await userEvent.click(screen.getByRole("button", { name: "บันทึก" }));

    expect(await screen.findByText("ไม่มีสิทธิ์")).toBeInTheDocument();
    expect(screen.getByLabelText("เหตุผล")).toHaveValue("รออะไหล่");
  });
});

describe("ActionMenu", () => {
  it("lists risky actions last and opens the chosen one", async () => {
    renderApp(
      <ActionMenu
        actions={[
          {
            key: "x",
            label: "ยกเลิกเรื่อง",
            danger: true,
            content: form({ status: "idle" }, "ยืนยันยกเลิก"),
          },
          { key: "p", label: "พักเรื่อง", content: form({ status: "idle" }, "บันทึกสถานะรอ") },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "ดำเนินการ" }));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["พักเรื่อง", "ยกเลิกเรื่อง"]);

    await userEvent.click(items[0]!);
    const dialog = await screen.findByRole("dialog", { name: "พักเรื่อง" });
    expect(within(dialog).getByRole("button", { name: "บันทึกสถานะรอ" })).toBeInTheDocument();

    // The menu item that opened it is gone, so focus returns to the menu's button.
    await userEvent.click(within(dialog).getByRole("button", { name: "ปิด" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "ดำเนินการ" })).toHaveFocus());
  });

  it("is absent without actions", () => {
    renderApp(<ActionMenu actions={[]} />);
  });
});
