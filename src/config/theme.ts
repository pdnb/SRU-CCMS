import type { ThemeConfig } from "antd";

/**
 * Ant Design default theme with the Thai typeface. Radius, sizing and layout
 * stay at the library defaults. A few colors are darker than the defaults so
 * text meets WCAG AA contrast (4.5:1); see ADR-0010. Hand-written CSS mirrors
 * these through the `--app-*` variables in `src/app/globals.css`.
 */
export const themeConfig: ThemeConfig = {
  cssVar: {},
  token: {
    fontFamily: "'Anuphan', 'IBM Plex Sans Thai', 'Segoe UI', 'Helvetica Neue', sans-serif",
    // Ant Design blue-7: 6.4:1 on white, as a link or behind white button text.
    colorPrimary: "#0958d9",
    colorInfo: "#0958d9",
    colorLink: "#0958d9",
    // Ant Design red-7: danger buttons and error text on white.
    colorError: "#cf1322",
    // The defaults (45% black) are about 3.3:1 on white and on the page grey.
    colorTextDescription: "rgba(0, 0, 0, 0.65)",
    colorTextTertiary: "rgba(0, 0, 0, 0.65)",
  },
};
