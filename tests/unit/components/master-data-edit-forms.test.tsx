// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ActionState } from "@/modules/identity/action-state";
import {
  MasterDataCategoryEditForm,
  MasterDataItemEditForm,
} from "@/modules/system/components/master-data-edit-forms";
import { renderApp } from "../helpers/render";

const spyAction = () =>
  vi.fn(async (previous: ActionState, formData: FormData): Promise<ActionState> => {
    void formData;
    return previous;
  });

const submitted = (action: ReturnType<typeof spyAction>) =>
  Object.fromEntries(action.mock.calls[0]![1].entries());

describe("master data edit forms", () => {
  it("submits a relabelled item with its identity and unchanged settings", async () => {
    const action = spyAction();
    renderApp(
      <MasterDataItemEditForm
        action={action}
        lockCode
        item={{
          id: "item-1",
          categoryId: "cat-1",
          code: "KEEP",
          label: "เดิม",
          value: "",
          sortOrder: 3,
          isActive: true,
        }}
      />,
    );

    const label = screen.getByRole("textbox", { name: "ชื่อรายการ" });
    await userEvent.clear(label);
    await userEvent.type(label, "ใหม่");
    await userEvent.click(screen.getByRole("button", { name: "บันทึกรายการ" }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(submitted(action)).toMatchObject({
      itemId: "item-1",
      categoryId: "cat-1",
      code: "KEEP",
      label: "ใหม่",
      sortOrder: "3",
      isActive: "true",
    });
    expect(screen.getByRole("textbox", { name: "รหัส" })).toHaveAttribute("readonly");
  });

  it("submits a renamed category", async () => {
    const action = spyAction();
    renderApp(
      <MasterDataCategoryEditForm
        action={action}
        category={{ id: "cat-1", code: "TYPE", name: "เดิม", description: "" }}
      />,
    );

    const name = screen.getByRole("textbox", { name: "ชื่อหมวดหมู่" });
    await userEvent.clear(name);
    await userEvent.type(name, "ใหม่");
    await userEvent.click(screen.getByRole("button", { name: "บันทึกหมวดหมู่" }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(submitted(action)).toMatchObject({ categoryId: "cat-1", code: "TYPE", name: "ใหม่" });
  });
});
