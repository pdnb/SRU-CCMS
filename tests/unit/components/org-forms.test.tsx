// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ActionState } from "@/modules/identity/action-state";
import { choose, renderApp } from "../helpers/render";
import { DepartmentForm } from "@/modules/organization/components/org-forms";

const PARENT = "ศูนย์คอมพิวเตอร์ (CC)";
const departments = [{ id: "dept-1", code: "CC", name: "ศูนย์คอมพิวเตอร์", parentId: null }];

describe("DepartmentForm", () => {
  // A plain `<form action>` is reset after a rejected save: the parent went back
  // to "none" and the unit to "active", ready to be saved wrongly on the retry.
  it("keeps the chosen parent and status when the server rejects it", async () => {
    const action = vi.fn(async (_prev: ActionState, _data: FormData): Promise<ActionState> => ({
      status: "error",
      message: "รหัสไม่ถูกต้อง",
    }));
    renderApp(<DepartmentForm action={action} departments={departments} />);

    await userEvent.type(screen.getByRole("textbox", { name: /รหัสหน่วยงาน/ }), "BAD CODE");
    await userEvent.type(screen.getByRole("textbox", { name: "ชื่อหน่วยงาน" }), "งานเครือข่าย");
    await choose("หน่วยงานแม่", PARENT);
    await userEvent.click(screen.getByRole("checkbox", { name: "เปิดใช้งาน" }));
    await userEvent.click(screen.getByRole("button", { name: "สร้างหน่วยงาน" }));

    expect(await screen.findByText("รหัสไม่ถูกต้อง")).toBeInTheDocument();
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(action.mock.calls[0]![1].get("parentId")).toBe("dept-1");
    expect(action.mock.calls[0]![1].has("isActive")).toBe(false);
    expect(document.querySelector('input[name="parentId"]')).toHaveValue("dept-1");
    expect(screen.getByRole("checkbox", { name: "เปิดใช้งาน" })).not.toBeChecked();
  });
});
