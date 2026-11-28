import type { ThemeConfig } from "antd";

/**
 * Ant Design default theme. The only override is the Thai typeface; colors,
 * radius, sizing and component tokens stay at the library defaults.
 * Hand-written CSS mirrors those defaults through the `--app-*` variables in
 * `src/app/globals.css`.
 */
export const themeConfig: ThemeConfig = {
  cssVar: {},
  token: {
    fontFamily: "'Anuphan', 'IBM Plex Sans Thai', 'Segoe UI', 'Helvetica Neue', sans-serif",
  },
};
