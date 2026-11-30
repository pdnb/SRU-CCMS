/** Helpers shared by the specs. Every page also fails a test on a script error. */
import { existsSync } from "node:fs";
import path from "node:path";
import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import { CONTROL_URL, DATABASE_URL, OUTPUT_DIR, PASSWORD, USERS } from "./env";

export { expect } from "@playwright/test";

export type UserKey = keyof typeof USERS;

/** Plain HTTP on localhost: `upgrade-insecure-requests` upgrades prefetches (known). */
const KNOWN_CONSOLE_NOISE = /ERR_SSL_PROTOCOL_ERROR/;

function watch(page: Page, errors: string[]): void {
  page.on("pageerror", (error) => errors.push(`${page.url()} :: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error" || KNOWN_CONSOLE_NOISE.test(message.text())) return;
    errors.push(`${page.url()} :: ${message.text()}`);
  });
}

export async function signInPage(page: Page, username: string, password = PASSWORD) {
  await page.goto("/login");
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', password);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
}

/** One login per account per run, so the login rate limit is never in the way. */
async function sessionFile(browser: Browser, who: UserKey): Promise<string> {
  const file = path.join(OUTPUT_DIR, `session-${who}-${process.env.E2E_RUN_ID}.json`);
  if (existsSync(file)) return file;

  const context = await browser.newContext();
  const page = await context.newPage();
  await signInPage(page, USERS[who]);
  await page.waitForURL(/\/dashboard/);
  await context.storageState({ path: file });
  await context.close();
  return file;
}

export const test = base.extend<{
  as: (who: UserKey) => Promise<Page>;
  consoleErrors: string[];
}>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      watch(page, errors);
      await use(errors);
      expect(errors, "browser console errors").toEqual([]);
    },
    { auto: true },
  ],
  as: async ({ browser, consoleErrors, contextOptions }, provide) => {
    const contexts: Array<{ close(): Promise<void> }> = [];
    await provide(async (who) => {
      const context = await browser.newContext({
        ...contextOptions,
        storageState: await sessionFile(browser, who),
      });
      contexts.push(context);
      const page = await context.newPage();
      watch(page, consoleErrors);
      page.on("dialog", (dialog) => void dialog.accept());
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export async function open(page: Page, url: string): Promise<void> {
  const response = await page.goto(url);
  expect(response?.status() ?? 200, `status of ${url}`).toBeLessThan(400);
  await page.waitForLoadState("networkidle");
}

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/**
 * Clicks a form button and waits for the Server Action to answer. Waiting for
 * the button to disappear is not enough: its label changes while pending.
 */
export async function act(page: Page, label: string): Promise<void> {
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => candidate.request().method() === "POST"),
    button(page, label).click(),
  ]);
  await response.finished();
  await page.waitForLoadState("networkidle");
}

/** Opens the `<details>` holding a form, when the form is collapsed. */
export async function reveal(page: Page, submitLabel: string): Promise<void> {
  const target = button(page, submitLabel);
  if (await target.isVisible()) return;
  const details = page.locator("details").filter({ has: page.locator("form") });
  for (const entry of await details.all()) {
    if ((await entry.getByRole("button", { name: submitLabel, exact: true }).count()) > 0) {
      await entry.locator("summary").first().click();
      return;
    }
  }
}

export async function db<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(sql, params)).rows as T[];
  } finally {
    await client.end();
  }
}

export interface Mail {
  to: string[];
  text: string;
}

export async function waitForMail(to: string, containing: string): Promise<Mail> {
  let found: Mail | undefined;
  await expect
    .poll(
      async () => {
        const messages = (await (await fetch(`${CONTROL_URL}/mail`)).json()) as Mail[];
        found = messages.find((m) => m.to.includes(to) && m.text.includes(containing));
        return found !== undefined;
      },
      { message: `mail to ${to} containing ${containing}`, timeout: 45_000 },
    )
    .toBe(true);
  return found!;
}
