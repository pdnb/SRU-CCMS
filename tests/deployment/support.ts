/** Plumbing of the deployment rehearsal: Docker, HTTPS, mail and the report. */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import path from "node:path";

export const MODE: "s3" | "local" = process.env.DEPLOY_STORAGE === "local" ? "local" : "s3";
export const PROJECT = "sru-ccms-rehearsal";
export const HOST = "ccms.rehearsal.test";
export const HTTPS_PORT = 18443;
export const DB_PORT = 15433;
export const MAIL_PORT = 18025;
export const APP_URL = `https://${HOST}:${HTTPS_PORT}`;

export const ROOT = path.resolve(".");
export const OUT = path.resolve(".e2e-output/deploy");
export const ENV_FILE = path.join(OUT, "rehearsal.env");
export const IDENTITY_DIR = path.join(OUT, "identity");
const REPORT = path.join(OUT, `report-${MODE}.log`);
/** Beside the original so that relative paths resolve the same way. */
export const GENERATED_COMPOSE = path.resolve("docker/.rehearsal.generated.yml");

const secret = (bytes = 24) => randomBytes(bytes).toString("hex");

export function createSecrets() {
  return {
    AUTH_SECRET: randomBytes(48).toString("base64url"),
    POSTGRES_PASSWORD: secret(),
    APP_DB_PASSWORD: secret(),
    REDIS_PASSWORD: secret(),
    MONITORING_TOKEN: secret(),
    SEED_ADMIN_PASSWORD: `Rh1!${secret(10)}`,
    S3_ACCESS_KEY_ID: `AK${secret(8)}`,
    S3_SECRET_ACCESS_KEY: secret(),
    BACKUP_OFFSITE_ACCESS_KEY_ID: `AK${secret(8)}`,
    BACKUP_OFFSITE_SECRET_ACCESS_KEY: secret(),
  };
}

export type Secrets = ReturnType<typeof createSecrets>;

let envKeys: string[] = [];

export function writeEnvFile(values: Record<string, string>): void {
  envKeys = Object.keys(values);
  writeFileSync(
    ENV_FILE,
    Object.entries(values)
      .map(([key, value]) => `${key}=${value}`)
      .join("\n") + "\n",
  );
}

/** Variables in the shell would override the env file, so they are removed. */
function cleanEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of envKeys) delete env[key];
  return { ...env, ...extra };
}

export interface Result {
  status: number | null;
  stdout: string;
  output: string;
}

export function docker(
  args: string[],
  options: { env?: Record<string, string>; timeout?: number; allowFailure?: boolean } = {},
): Result {
  const result = spawnSync("docker", args, {
    cwd: ROOT,
    env: cleanEnv(options.env ?? {}),
    encoding: "utf8",
    timeout: options.timeout ?? 15 * 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`docker ${args.join(" ")} failed (${result.status}):\n${output.slice(-4000)}`);
  }
  return { status: result.status, stdout: result.stdout ?? "", output };
}

const composeBase = () => [
  "compose",
  "-p",
  PROJECT,
  "--env-file",
  ENV_FILE,
  "-f",
  GENERATED_COMPOSE,
  "-f",
  "tests/deployment/compose.rehearsal.yml",
];

export function compose(args: string[], options: Parameters<typeof docker>[1] = {}): Result {
  return docker([...composeBase(), ...args], options);
}

/**
 * `exclude_from_hc` is a Coolify extension that plain Compose rejects; it is the
 * only difference between the file rehearsed here and the one deployed.
 */
export function generateCompose(): string {
  const source = readFileSync("docker/docker-compose.prod.yml", "utf8");
  const lines = source.split(/\r?\n/);
  const kept = lines.filter((line) => !/^\s+exclude_from_hc:/.test(line));
  if (lines.length - kept.length !== 1) throw new Error("Expected exactly one exclude_from_hc");
  writeFileSync(GENERATED_COMPOSE, kept.join("\n"));
  return source;
}

interface Service {
  name: string;
  state: string;
  health: string;
  exitCode: number;
}

export function services(): Service[] {
  const { stdout } = compose(["ps", "--all", "--format", "json"]);
  return stdout
    .split("\n")
    .filter((line) => line.trim().startsWith("{"))
    .map((line) => {
      const row = JSON.parse(line) as Record<string, string | number>;
      return {
        name: String(row.Service),
        state: String(row.State),
        health: String(row.Health ?? ""),
        exitCode: Number(row.ExitCode ?? 0),
      };
    });
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function until<T>(
  what: string,
  probe: () => Promise<T | undefined | false> | T | undefined | false,
  timeoutMs = 120_000,
  everyMs = 2000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(everyMs);
  }
  throw new Error(`Timed out waiting for ${what}${last ? `: ${String(last)}` : ""}`);
}

export const healthy = (...names: string[]) =>
  until(
    `${names.join(", ")} to be healthy`,
    () => {
      const current = services();
      return names.every((name) =>
        current.some((s) => s.name === name && s.state === "running" && s.health === "healthy"),
      );
    },
    240_000,
  );

export interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** HTTPS through the proxy, by host name, accepting its self-signed certificate. */
export function get(urlPath: string, headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const call = httpsRequest(
      {
        host: "127.0.0.1",
        port: HTTPS_PORT,
        servername: HOST,
        path: urlPath,
        headers: { host: `${HOST}:${HTTPS_PORT}`, ...headers },
        rejectUnauthorized: false,
        timeout: 15_000,
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (body += chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body }),
        );
      },
    );
    call.on("timeout", () => call.destroy(new Error("timeout")));
    call.on("error", reject);
    call.end();
  });
}

export interface OpsBody {
  status: "ok" | "warning" | "critical";
  alerts: Array<{ code: string; level: string }>;
  backup: { lastSuccessAt: string | null; offsite: boolean; lastRestoreCheckAt: string | null };
}

export async function ops(token: string): Promise<{ http: number; body: OpsBody }> {
  const reply = await get("/api/ops/status", { authorization: `Bearer ${token}` });
  return { http: reply.status, body: JSON.parse(reply.body) as OpsBody };
}

export const alertCodes = (body: OpsBody) => body.alerts.map((alert) => alert.code).sort();

export async function mailContaining(to: string, text: string): Promise<string> {
  return until(
    `mail to ${to} containing "${text}"`,
    async () => {
      const base = `http://127.0.0.1:${MAIL_PORT}/api/v1`;
      const list = (await (await fetch(`${base}/messages?limit=200`)).json()) as {
        messages: Array<{ ID: string; To: Array<{ Address: string }>; Subject: string }>;
      };
      for (const message of list.messages) {
        if (!message.To.some((entry) => entry.Address === to)) continue;
        const full = (await (await fetch(`${base}/message/${message.ID}`)).json()) as {
          Text: string;
        };
        if (message.Subject.includes(text) || full.Text.includes(text)) return full.Text;
      }
      return false;
    },
    90_000,
  );
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

let passed = 0;

export function startReport(): void {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(IDENTITY_DIR, { recursive: true });
  writeFileSync(REPORT, "");
}

export function say(line: string): void {
  process.stdout.write(`${line}\n`);
  appendFileSync(REPORT, `${line}\n`);
}

/** A failed check stops the rehearsal: later steps would build on it. */
export function check(name: string, condition: unknown, detail?: unknown): asserts condition {
  if (!condition) {
    say(`  ✘ ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
    throw new Error(`Check failed: ${name}`);
  }
  passed += 1;
  say(`  ✔ ${name}`);
}

export async function step(title: string, action: () => Promise<void>): Promise<void> {
  say(`\n■ ${title}`);
  const started = Date.now();
  await action();
  say(`  (${Math.round((Date.now() - started) / 1000)} s)`);
}

export const passedChecks = () => passed;
