/**
 * Starts everything the E2E run needs, from an empty scratch database: the
 * standalone production build, the real worker and a real SMTP server. Run
 * `pnpm build` first. Playwright starts and stops this process.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, createWriteStream, existsSync, mkdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import Redis from "ioredis";
import { Client } from "pg";
import { startSmtpServer } from "../../integration/helpers/smtp";
import {
  APP_PORT,
  BASE_URL,
  CONTROL_PORT,
  DATABASE_URL,
  emailOf,
  OUTPUT_DIR,
  PASSWORD,
  REDIS_URL,
  USERS,
} from "./env";

const standalone = path.resolve(".next/standalone");

async function recreateDatabase(): Promise<void> {
  const url = new URL(DATABASE_URL);
  const name = url.pathname.slice(1);
  // This drops the database, so refuse anything that is not clearly scratch.
  if (!/^[a-z0-9_]+_e2e$/.test(name)) throw new Error("E2E database name must end with _e2e");
  url.pathname = "/postgres";
  const admin = new Client({ connectionString: url.toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
}

function prismaCli(args: string, env: NodeJS.ProcessEnv): void {
  const result = spawnSync(`pnpm exec prisma ${args}`, { shell: true, env, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`prisma ${args} failed:\n${result.stderr}`);
}

async function main(): Promise<void> {
  if (!existsSync(path.join(standalone, "server.js"))) {
    throw new Error("No production build found. Run `pnpm build` first.");
  }
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const smtp = await startSmtpServer();

  const appEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    // A scratch stack on plain HTTP with fixed test secrets.
    PREFLIGHT_MODE: "warn",
    DATABASE_URL,
    REDIS_URL,
    AUTH_SECRET: "e2e-scratch-secret-0123456789-0123456789-abc",
    AUTH_TRUST_HOST: "true",
    AUTH_GOOGLE_ID: "",
    AUTH_GOOGLE_SECRET: "",
    APP_URL: BASE_URL,
    AUTH_URL: BASE_URL,
    LOG_LEVEL: "warn",
    STORAGE_DRIVER: "local",
    STORAGE_LOCAL_DIR: path.join(OUTPUT_DIR, "storage"),
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(smtp.port),
    SMTP_SECURE: "false",
    SMTP_USER: "",
    SMTP_PASSWORD: "",
  };

  await recreateDatabase();
  prismaCli("migrate deploy", appEnv);
  prismaCli("db seed", {
    ...appEnv,
    SEED_ADMIN_USERNAME: USERS.admin,
    SEED_ADMIN_PASSWORD: PASSWORD,
    SEED_ADMIN_EMAIL: emailOf(USERS.admin),
  });
  const redis = new Redis(REDIS_URL);
  await redis.flushdb();
  redis.disconnect();

  Object.assign(process.env, appEnv);
  const { createFixtures } = await import("./fixtures");
  await createFixtures();

  rmSync(path.join(standalone, ".next/static"), { recursive: true, force: true });
  cpSync(".next/static", path.join(standalone, ".next/static"), { recursive: true });
  cpSync("public", path.join(standalone, "public"), { recursive: true });

  const children: ChildProcess[] = [];
  function start(name: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) {
    const child = spawn(process.execPath, args, { cwd, env });
    const log = createWriteStream(path.join(OUTPUT_DIR, `${name}.log`));
    child.stdout.pipe(log);
    child.stderr.pipe(log);
    child.on("exit", (code) => {
      if (code) console.error(`${name} exited with ${code}; see ${OUTPUT_DIR}/${name}.log`);
    });
    children.push(child);
  }

  start("server", ["server.js"], standalone, {
    ...appEnv,
    PORT: String(APP_PORT),
    HOSTNAME: "localhost",
  });
  start(
    "worker",
    ["--conditions=react-server", "--import", "tsx", "src/worker/main.ts"],
    process.cwd(),
    { ...appEnv, LOG_LEVEL: "info" },
  );

  async function ready(): Promise<boolean> {
    try {
      const health = await fetch(`${BASE_URL}/api/health`);
      const probe = new Redis(REDIS_URL);
      const beat = await probe.get("ccms:worker:heartbeat");
      probe.disconnect();
      return health.ok && beat !== null;
    } catch {
      return false;
    }
  }

  createServer((request, response) => {
    if (request.url === "/mail") {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(smtp.messages));
      return;
    }
    void ready().then((ok) => {
      response.statusCode = ok ? 200 : 503;
      response.end(ok ? "ready" : "starting");
    });
  }).listen(CONTROL_PORT, "localhost");

  const stop = () => {
    for (const child of children) child.kill();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.on("exit", () => children.forEach((child) => child.kill()));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
