// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Input } from "antd";
import { describe, expect, it, vi } from "vitest";
import { ActionForm } from "@/components/common/ActionForm";
import type { ActionState } from "@/modules/identity/action-state";

const setup = (result: ActionState, resetOnSuccess = true) => {
  const action = vi.fn(async (_prev: ActionState, _data: FormData) => result);
  render(
    <ActionForm
      action={action}
      fields={{ taskId: "task-1" }}
      submitLabel="บันทึก"
      resetOnSuccess={resetOnSuccess}
    >
      <label htmlFor="note">บันทึกความคืบหน้า</label>
      <input id="note" name="note" />
    </ActionForm>,
  );
  return action;
};

const note = () => screen.getByLabelText<HTMLInputElement>("บันทึกความคืบหน้า");

describe("ActionForm", () => {
  it("submits typed and hidden fields when the button is clicked", async () => {
    const action = setup({ status: "success", message: "สำเร็จ" });

    await userEvent.type(note(), "เดินสายแล้ว");
    await userEvent.click(screen.getByRole("button", { name: /บันทึก/ }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const data = action.mock.calls[0]![1];
    expect(data.get("taskId")).toBe("task-1");
    expect(data.get("note")).toBe("เดินสายแล้ว");
    expect(await screen.findByText("สำเร็จ")).toBeInTheDocument();
  });

  it("keeps what the user typed when the server rejects it", async () => {
    setup({ status: "error", message: "ข้อมูลไม่ครบ" });

    await userEvent.type(note(), "ข้อความยาว");
    await userEvent.click(screen.getByRole("button", { name: /บันทึก/ }));

    expect(await screen.findByText("ข้อมูลไม่ครบ")).toBeInTheDocument();
    expect(note().value).toBe("ข้อความยาว");
  });

  // Ant Design's animated loading icon can stay in the DOM after a fast reply,
  // leaving screen readers announcing "loading" on an idle button.
  it("restores the button's accessible name once the action has finished", async () => {
    let finish: (state: ActionState) => void = () => undefined;
    const action = () => new Promise<ActionState>((resolve) => (finish = resolve));
    render(<ActionForm action={action} submitLabel="บันทึกผล" />);
    const button = screen.getByRole("button");

    await userEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveAttribute("aria-busy", "true");

    finish({ status: "error", message: "ข้อมูลไม่ครบ" });

    await screen.findByText("ข้อมูลไม่ครบ");
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAccessibleName("บันทึกผล");
    expect(button).toHaveAttribute("aria-busy", "false");
  });

  it("clears the inputs after success when asked to", async () => {
    setup({ status: "success", message: "สำเร็จ" });

    await userEvent.type(note(), "ครั้งที่หนึ่ง");
    await userEvent.click(screen.getByRole("button", { name: /บันทึก/ }));

    await waitFor(() => expect(note().value).toBe(""));
  });

  // `form.reset()` does not clear this one, so a password stayed on screen.
  it("clears an Ant Design password input after success", async () => {
    const action = async (): Promise<ActionState> => ({ status: "success", message: "สำเร็จ" });
    render(
      <ActionForm action={action} submitLabel="ตั้งรหัสผ่าน" resetOnSuccess>
        <Input.Password aria-label="รหัสผ่าน" name="password" />
      </ActionForm>,
    );

    await userEvent.type(screen.getByLabelText("รหัสผ่าน"), "temporary");
    await userEvent.click(screen.getByRole("button", { name: "ตั้งรหัสผ่าน" }));

    await screen.findByText("สำเร็จ");
    await waitFor(() => expect(screen.getByLabelText("รหัสผ่าน")).toHaveValue(""));
  });

  it("asks for confirmation and does nothing when declined", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const action = vi.fn(async (): Promise<ActionState> => ({ status: "success" }));
    render(<ActionForm action={action} submitLabel="ส่งงาน" confirmText="ยืนยันส่งงาน?" />);

    await userEvent.click(screen.getByRole("button", { name: /ส่งงาน/ }));

    expect(confirm).toHaveBeenCalledWith("ยืนยันส่งงาน?");
    expect(action).not.toHaveBeenCalled();
  });
});
