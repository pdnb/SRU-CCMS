import type { ThemeConfig } from "antd";

/**
 * Ant Design theme with the Thai typeface. A few colors are darker than the
 * library's so text meets WCAG AA contrast (4.5:1); see ADR-0010. Hand-written
 * CSS mirrors these through the `--app-*` variables in `src/app/globals.css`.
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
    // "Choose one" prompts are read, not decoration.
    colorTextPlaceholder: "rgba(0, 0, 0, 0.6)",
  },
  components: {
    Card: { headerFontSize: 16, headerHeight: 48, headerPadding: 20, bodyPadding: 20 },
    Descriptions: { itemPaddingBottom: 12 },
    // Spacing between fields comes from the form's own grid.
    Form: { itemMarginBottom: 0, verticalLabelPadding: "0 0 4px" },
    Statistic: { titleFontSize: 13, contentFontSize: 24 },
    Table: { headerBg: "#f5f7fa", headerSplitColor: "transparent", rowHoverBg: "#f0f6ff" },
  },
};
