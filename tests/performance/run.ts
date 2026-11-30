/**
 * Load test of the production build against a large scratch database.
 * Needs k6 and `pnpm build`. Run: `pnpm test:performance`.
 */
import { spawn, spawnSync } from "node:child_process";
import { cpSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { Client } from "pg";

const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/sru_ccms_perf";
const REDIS_URL = process.env.PERF_REDIS_URL ?? "redis://127.0.0.1:6379/10";
const PORT = 3109;
const BASE_URL = `http://localhost:${PORT}`;
const PASSWORD = "Perf-Scratch-Pass-5518";
const standalone = path.resolve(".next/standalone");

const env: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: "production",
  // A scratch stack on plain HTTP with fixed test secrets.
  PREFLIGHT_MODE: "warn",
  DATABASE_URL,
  REDIS_URL,
  AUTH_SECRET: "perf-scratch-secret-0123456789-0123456789-ab",
  AUTH_TRUST_HOST: "true",
  APP_URL: BASE_URL,
  AUTH_URL: BASE_URL,
  LOG_LEVEL: "warn",
  SMTP_HOST: "",
};

async function withClient<T>(url: string, run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

function prisma(args: string, extra: Record<string, string> = {}): void {
  const result = spawnSync(`pnpm exec prisma ${args}`, {
    shell: true,
    env: { ...env, ...extra },
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`prisma ${args} failed:\n${result.stderr}`);
}

async function prepare(): Promise<void> {
  const url = new URL(DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/^[a-z0-9_]+_perf$/.test(name)) throw new Error("database name must end with _perf");
  url.pathname = "/postgres";
  await withClient(url.toString(), async (admin) => {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${name}"`);
  });
  prisma("migrate deploy");
  prisma("db seed", {
    SEED_ADMIN_USERNAME: "perfadmin",
    SEED_ADMIN_PASSWORD: PASSWORD,
    SEED_ADMIN_EMAIL: "perfadmin@sru.ac.th",
  });
  await withClient(DATABASE_URL, async (client) => {
    await client.query("UPDATE users SET must_change_password = false");
    await client.query(readFileSync("tests/performance/seed-volume.sql", "utf8"));
    const { rows } = await client.query(
      `SELECT (SELECT count(*) FROM tasks) AS tasks, (SELECT count(*) FROM tickets) AS tickets,
              (SELECT count(*) FROM audit_logs) AS audit_logs,
              (SELECT count(*) FROM notifications) AS notifications,
              (SELECT count(*) FROM users) AS users`,
    );
    process.stdout.write(`volume: ${JSON.stringify(rows[0])}
`);
  });
}

async function sessionCookie(): Promise<string> {
  const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
  const page = await browser.newPage();
  await page.goto(`${BASE_URL}/login`);
  await page.fill('input[name="username"]', "perfadmin");
  await page.fill('input[name="password"]', PASSWORD);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 60_000 });
  const cookies = await page.context().cookies();
  await browser.close();
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

async function apiToken(): Promise<string> {
  Object.assign(process.env, env);
  const { createApiToken } = await import("@/modules/integration/token-service");
  const { loadWorkContext } = await import("@/modules/work-management/work-context-service");
  const { prisma: db } = await import("@/lib/db/prisma");
  const admin = await db.user.findUniqueOrThrow({ where: { username: "perfadmin" } });
  const { token } = await createApiToken(
    { name: "perf", userId: admin.id, scopes: ["tickets:read"], expiresInDays: 1 },
    { actorUserId: admin.id, ipAddress: null, userAgent: "perf" },
    await loadWorkContext(admin.id),
  );
  await db.$disconnect();
  return token;
}

/** Reads of one background scan: the first creates reminders, the second finds none. */
async function measureReminders(): Promise<void> {
  Object.assign(process.env, env);
  const { scanReminders } = await import("@/modules/notification/reminders");
  const { prisma: db } = await import("@/lib/db/prisma");
  for (const label of ["first scan", "repeat scan"]) {
    const started = Date.now();
    const created = await scanReminders();
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    process.stdout.write(`reminders ${label}: ${created} created in ${seconds} s
`);
  }
  await db.$disconnect();
}

async function main(): Promise<void> {
  await prepare();
  if (process.argv.includes("--reminders-only")) {
    await measureReminders();
    return;
  }
  cpSync(".next/static", path.join(standalone, ".next/static"), { recursive: true });
  cpSync("public", path.join(standalone, "public"), { recursive: true });

  const server = spawn(process.execPath, ["server.js"], {
    cwd: standalone,
    env: { ...env, PORT: String(PORT), HOSTNAME: "127.0.0.1" },
    stdio: "inherit",
  });
  let status = 1;
  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (
        await fetch(`${BASE_URL}/api/health`).then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    const k6 = spawnSync("k6", ["run", "--quiet", "tests/performance/load.js"], {
      stdio: "inherit",
      env: {
        ...process.env,
        // k6 resolves "localhost" to IPv4 only, so name that address outright.
        BASE_URL: `http://127.0.0.1:${PORT}`,
        SESSION_COOKIE: await sessionCookie(),
        API_TOKEN: await apiToken(),
      },
    });
    status = k6.status ?? 1;
    await measureReminders();
  } finally {
    server.kill();
  }
  process.exit(status);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
