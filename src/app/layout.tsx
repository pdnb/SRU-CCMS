import type { Metadata, Viewport } from "next";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import "@fontsource/anuphan/400.css";
import "@fontsource/anuphan/500.css";
import "@fontsource/anuphan/600.css";
import "@fontsource/anuphan/700.css";
import "./globals.css";
import { AntdProviders } from "@/components/layout/AntdProviders";
import { appConfig } from "@/config/app";

// The production CSP carries a per-request script nonce (src/proxy.ts). Next.js
// can only stamp that nonce on pages rendered per request; a prerendered page
// would have all of its scripts blocked.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: `${appConfig.name} | ${appConfig.nameTh}`,
    template: `%s | ${appConfig.name}`,
  },
  description: "ระบบบริหารจัดการงานและภารกิจของศูนย์คอมพิวเตอร์ มหาวิทยาลัยราชภัฏสุราษฎร์ธานี",
  applicationName: appConfig.name,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0958d9",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th">
      <body>
        <AntdRegistry>
          <AntdProviders>{children}</AntdProviders>
        </AntdRegistry>
      </body>
    </html>
  );
}
