// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  ForceSignOutForm,
  ToggleStatusForm,
  UnlockUserForm,
} from "@/modules/identity/components/user-admin-forms";

const actions = vi.hoisted(() => {
  const idle = async () => ({ status: "idle" as const });
  return {
    setUserStatusAction: vi.fn(idle),
    unlockUserAction: vi.fn(idle),
    forceSignOutAction: vi.fn(idle),
    adminResetPasswordAction: vi.fn(idle),
    assignRolesAction: vi.fn(idle),
    generateResetLinkAction: vi.fn(idle),
  };
});

vi.mock("@/modules/identity/actions/user-actions", () => actions);

const cases: Array<[string, ReactElement, string, () => ReturnType<typeof vi.fn>]> = [
  [
    "deactivate account",
    <ToggleStatusForm key="a" userId="u-1" currentStatus="ACTIVE" />,
    "ปิดใช้งานบัญชี",
    () => actions.setUserStatusAction,
  ],
  [
    "unlock account",
    <UnlockUserForm key="b" userId="u-1" />,
    "ปลดล็อกบัญชี",
    () => actions.unlockUserAction,
  ],
  [
    "force sign-out",
    <ForceSignOutForm key="c" userId="u-1" />,
    "บังคับออกจากระบบ",
    () => actions.forceSignOutAction,
  ],
];

describe("user administration confirm buttons", () => {
  it.each(cases)("%s runs its action after confirmation", async (_n, element, label, action) => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    action().mockClear();
    render(element);

    await userEvent.click(screen.getByRole("button", { name: label }));

    await waitFor(() => expect(action()).toHaveBeenCalledTimes(1));
  });
});
