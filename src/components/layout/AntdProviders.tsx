"use client";

import { App, ConfigProvider } from "antd";
import thTH from "antd/locale/th_TH";
import { themeConfig } from "@/config/theme";

/**
 * Client-side Ant Design providers.
 * `App` supplies context-aware message/notification/modal instances so that
 * components can use `App.useApp()` instead of static methods.
 */
export function AntdProviders({ children }: { children: React.ReactNode }) {
  return (
    <ConfigProvider locale={thTH} theme={themeConfig}>
      <App>{children}</App>
    </ConfigProvider>
  );
}
