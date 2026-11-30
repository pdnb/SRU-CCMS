import { defineConfig } from "@playwright/test";
import { BASE_URL, CONTROL_URL } from "./tests/e2e/support/env";

/**
 * End-to-end tests against the production build (`pnpm build` first). The specs
 * share one scratch database and run in file order.
 */
// One id per run keeps cached sessions from an earlier run out of this one.
process.env.E2E_RUN_ID ??= String(Date.now());

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: BASE_URL,
    // The installed Chrome by default; set E2E_CHANNEL=chromium for the bundled one.
    channel: process.env.E2E_CHANNEL ?? "chrome",
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
    viewport: { width: 1366, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "pnpm exec tsx --conditions=react-server tests/e2e/support/stack.ts",
    url: CONTROL_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
