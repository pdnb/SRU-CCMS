// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ActionState } from "@/modules/identity/action-state";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import { answer, renderApp } from "../helpers/render";

function renderForm() {
  const action = vi.fn(async (previous: ActionState, formData: FormData): Promise<ActionState> => {
    void formData;
    return previous;
  });
  renderApp(
    <ConfirmActionForm
      action={action}
      confirmText="ยืนยัน?"
      fields={{ teamId: "t-1" }}
      label="ลบทีมงาน"
      danger
    />,
  );
  return action;
}

describe("ConfirmActionForm", () => {
  it("submits the hidden fields once the user confirms", async () => {
    const action = renderForm();

    await userEvent.click(screen.getByRole("button", { name: "ลบทีมงาน" }));

    await answer("ยืนยัน");
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(action.mock.calls[0]![1].get("teamId")).toBe("t-1");
  });

  it("does not run the action when the user cancels", async () => {
    const action = renderForm();

    await userEvent.click(screen.getByRole("button", { name: "ลบทีมงาน" }));

    expect(await answer("ยกเลิก")).toHaveTextContent("ยืนยัน?");
    expect(action).not.toHaveBeenCalled();
  });
});
