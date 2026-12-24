/** Renders inside the application's Ant Design providers, as every page does. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfigProvider } from "antd";
import type { ReactElement, ReactNode } from "react";
import { expect, vi } from "vitest";
import { AntdProviders } from "@/components/layout/AntdProviders";

/** Browser APIs that Ant Design reads and jsdom does not have. */
export function stubBrowserApis() {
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
}

/** jsdom never reports the end of an animation, so a closing dialog would stay. */
function StillProviders({ children }: { children: ReactNode }) {
  return (
    <AntdProviders>
      <ConfigProvider theme={{ token: { motion: false } }}>{children}</ConfigProvider>
    </AntdProviders>
  );
}

export function renderApp(element: ReactElement) {
  stubBrowserApis();
  return render(element, { wrapper: StillProviders });
}

const optionNamed = (name: string) =>
  [...document.querySelectorAll<HTMLElement>(".ant-select-item-option")].find(
    (option) => option.title === name,
  );

/** Picks an option of an Ant Design select the way a user does. */
export async function choose(label: string | RegExp, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await waitFor(() => expect(optionNamed(option)).toBeDefined());
  await userEvent.click(optionNamed(option)!);
}

/** Answers the open confirmation dialog. */
export async function answer(button: "ยืนยัน" | "ยกเลิก") {
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: button }));
  return dialog;
}
