/**
 * Deployment rehearsal (ADR-0011): the production Compose stack behind an HTTPS
 * proxy, from empty volumes, with random secrets. It proves the Phase 9
 * acceptance criteria that a single machine can prove. It is NOT a deployment
 * on Coolify.
 *
 *   pnpm test:deploy                      S3 attachment storage
 *   DEPLOY_STORAGE=local pnpm test:deploy attachments on a volume
 *   DEPLOY_KEEP=1                         leave the stack running afterwards
 *
 * Only the Compose project `sru-ccms-rehearsal` is created and removed.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";
import {
  alertCodes,
  APP_URL,
  check,
  compose,
  createSecrets,
  DB_PORT,
  docker,
  ENV_FILE,
  generateCompose,
  GENERATED_COMPOSE,
  get,
  healthy,
  HOST,
  HTTPS_PORT,
  IDENTITY_DIR,
  MAIL_PORT,
  mailContaining,
  MODE,
  ops,
  OUT,
  passedChecks,
  PROJECT,
  say,
  services,
  sleep,
  startReport,
  step,
  until,
  writeEnvFile,
} from "./support";

const VERSION = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
/** The release before Phase 9, for the rollback rehearsal. */
const PREVIOUS = { commit: "da7719f", version: "0.8.0" };
const IMAGE = "sru-ccms-rehearsal";
const OWNER = "ccms_owner";
const DATABASE = "sru_ccms";
const SYSTEM_IMAGES = ["web", "worker", "release", "backup"] as const;

const secrets = createSecrets();
const ownerUrl = `postgresql://${OWNER}:${secrets.POSTGRES_PASSWORD}@127.0.0.1:${DB_PORT}/${DATABASE}`;
const appUrl = `postgresql://ccms_app:${secrets.APP_DB_PASSWORD}@127.0.0.1:${DB_PORT}/${DATABASE}`;

async function sql<T>(query: string, params: unknown[] = [], url = ownerUrl): Promise<T[]> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(query, params)).rows as T[];
  } finally {
    await client.end();
  }
}

const TABLES = [
  "users",
  "tickets",
  "ticket_attachments",
  "ticket_histories",
  "audit_logs",
  "notifications",
  "_prisma_migrations",
];

async function rowCounts(): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const table of TABLES) {
    const [row] = await sql<{ n: string }>(`SELECT count(*) AS n FROM "${table}"`);
    result[table] = Number(row!.n);
  }
  return result;
}

/** Runs a shell command inside the running backup service. */
function inBackup(script: string, allowFailure = false) {
  return compose(["exec", "-T", "backup", "sh", "-c", script], { allowFailure });
}

const latestSet = () => inBackup('. /opt/backup/lib.sh; basename "$(latest_backup)"').stdout.trim();

// ---------------------------------------------------------------------------
// Browser
// ---------------------------------------------------------------------------

let browser: Browser;
const pageErrors: string[] = [];

async function newPage(headers: Record<string, string> = {}): Promise<Page> {
  const context = await browser.newContext({
    baseURL: APP_URL,
    ignoreHTTPSErrors: true,
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
    viewport: { width: 1366, height: 900 },
    extraHTTPHeaders: headers,
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(`${page.url()} :: ${error.message}`));
  return page;
}

async function signIn(page: Page, username: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', password);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
}

async function signedIn(username: string, password: string): Promise<Page> {
  const page = await newPage();
  await signIn(page, username, password);
  await page.waitForURL(/\/(dashboard|profile)/, { timeout: 30_000 });
  return page;
}

async function fileTicket(page: Page, title: string): Promise<string> {
  await page.goto("/helpdesk/tickets/new");
  await page.fill('input[name="title"]', title);
  await page.fill('textarea[name="description"]', "บันทึกระหว่างการซ้อม deploy");
  await page.selectOption('select[name="categoryId"]', { label: "เครือข่าย" });
  await Promise.all([
    page.waitForURL(/\/helpdesk\/tickets\/[0-9a-f-]{36}/),
    page.getByRole("button", { name: "ส่งเรื่อง", exact: true }).click(),
  ]);
  return new URL(page.url()).pathname;
}

const ATTACHMENT = Buffer.from(
  `%PDF-1.4\n% หลักฐานการซ้อม deploy ${secrets.MONITORING_TOKEN.slice(0, 8)}\n%%EOF\n`,
);

async function download(page: Page, url: string): Promise<{ status: number; bytes: Buffer }> {
  await page.goto("/dashboard");
  const result = await page.evaluate(async (target) => {
    const response = await fetch(target);
    return {
      status: response.status,
      bytes: Array.from(new Uint8Array(await response.arrayBuffer())),
    };
  }, url);
  return { status: result.status, bytes: Buffer.from(result.bytes) };
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  startReport();
  say(`SRU-CCMS ${VERSION} — deployment rehearsal (attachment storage: ${MODE})`);

  const { USERS, PASSWORD, emailOf } = await import("../e2e/support/env");
  const composeSource = generateCompose();
  const baseValues: Record<string, string> = {
    ...secrets,
    APP_URL,
    APP_VERSION: VERSION,
    IMAGE_PREFIX: IMAGE,
    LOG_LEVEL: "info",
    STORAGE_DRIVER: MODE,
    S3_ENDPOINT: MODE === "s3" ? "http://s3.rehearsal.test:7070" : "",
    S3_BUCKET: MODE === "s3" ? "sru-ccms" : "",
    S3_FORCE_PATH_STYLE: "true",
    SMTP_HOST: "smtp.rehearsal.test",
    SMTP_PORT: "1025",
    MAIL_FROM: "SRU-CCMS <no-reply@rehearsal.test>",
    SEED_ADMIN_USERNAME: USERS.admin,
    SEED_ADMIN_EMAIL: emailOf(USERS.admin),
    BACKUP_OFFSITE_ENDPOINT: "http://offsite.rehearsal.test:7070",
    BACKUP_OFFSITE_BUCKET: "sru-ccms-backup",
    BACKUP_OFFSITE_FORCE_PATH_STYLE: "true",
    BACKUP_AGE_RECIPIENT: "",
    BACKUP_IDENTITY_DIR: IDENTITY_DIR.replaceAll("\\", "/"),
    RESTORE_TO_S3: String(MODE === "s3"),
    REHEARSAL_HTTPS_PORT: String(HTTPS_PORT),
    REHEARSAL_DB_PORT: String(DB_PORT),
    REHEARSAL_MAIL_PORT: String(MAIL_PORT),
  };
  writeEnvFile(baseValues);
  compose(["down", "--volumes", "--remove-orphans"], { allowFailure: true });

  await step("Compose file", async () => {
    const config = JSON.parse(
      docker([
        "compose",
        "--env-file",
        ENV_FILE,
        "-f",
        GENERATED_COMPOSE,
        "config",
        "--format",
        "json",
      ]).stdout,
    ) as {
      services: Record<
        string,
        { ports?: unknown[]; environment?: Record<string, string>; restart?: string }
      >;
    };
    const names = Object.keys(config.services).sort();
    check(
      "defines database, Redis, release job, web, worker and backup",
      names.join() === "backup,db,redis,release,web,worker",
      names,
    );
    check(
      "publishes no ports",
      Object.values(config.services).every((s) => !s.ports?.length),
    );
    check(
      "fixes the preflight to enforce",
      ["web", "worker", "release"].every(
        (n) => config.services[n]!.environment?.PREFLIGHT_MODE === "enforce",
      ),
    );
    check(
      "gives the web application and worker the restricted database account",
      ["web", "worker"].every((n) =>
        config.services[n]!.environment?.DATABASE_URL?.startsWith("postgresql://ccms_app:"),
      ),
    );
    check(
      "keeps the owner password and bootstrap password out of web and worker",
      ["web", "worker"].every((n) => {
        const environment = JSON.stringify(config.services[n]!.environment);
        return (
          !environment.includes(secrets.POSTGRES_PASSWORD) &&
          !environment.includes(secrets.SEED_ADMIN_PASSWORD)
        );
      }),
    );
    check(
      "contains no literal secret: every credential comes from a variable",
      composeSource
        .split("\n")
        .filter((line) => /^\s+[A-Z0-9_]*(PASSWORD|SECRET|TOKEN)[A-Z0-9_]*:/.test(line))
        .every((line) => /:\s+\$\{/.test(line)),
    );
    for (const name of ["AUTH_SECRET", "POSTGRES_PASSWORD", "REDIS_PASSWORD", "APP_DB_PASSWORD"]) {
      writeEnvFile({ ...baseValues, [name]: "" });
      const result = docker(
        ["compose", "--env-file", ENV_FILE, "-f", GENERATED_COMPOSE, "config", "-q"],
        { allowFailure: true },
      );
      check(`refuses to render without ${name}`, result.status !== 0);
    }
    writeEnvFile(baseValues);
  });

  await step("Build the production images", async () => {
    compose(["build", "web", "worker", "release", "backup"], { timeout: 30 * 60_000 });
    for (const name of SYSTEM_IMAGES) {
      const image = `${IMAGE}-${name}:${VERSION}`;
      const config = JSON.parse(docker(["image", "inspect", image]).stdout)[0].Config as {
        User: string;
        Env: string[];
      };
      check(
        `${name}: runs as a non-root user`,
        !["", "root", "0"].includes(config.User),
        config.User,
      );
      check(
        `${name}: image environment holds no credentials or connection strings`,
        !config.Env.some((entry) => /(SECRET|PASSWORD|TOKEN|DATABASE_URL|REDIS_URL)=/.test(entry)),
      );
      const found = docker([
        "run",
        "--rm",
        "--entrypoint",
        "sh",
        image,
        "-c",
        "find /app /opt -name '.env*' -not -path '*/node_modules/*' 2>/dev/null || true",
      ]).stdout.trim();
      check(`${name}: image contains no .env file`, found === "", found);
    }
  });

  const identity = docker([
    "run",
    "--rm",
    "--entrypoint",
    "age-keygen",
    `${IMAGE}-backup:${VERSION}`,
  ]).stdout;
  writeFileSync(path.join(IDENTITY_DIR, "age.key"), identity);
  baseValues.BACKUP_AGE_RECIPIENT = /public key: (age1\S+)/.exec(identity)![1]!;
  writeEnvFile(baseValues);

  await step("First deployment from empty volumes", async () => {
    compose(["up", "-d", "--no-build"]);
    await healthy("db", "redis", "web", "worker");
    const release = services().find((s) => s.name === "release")!;
    check(
      "release job applied migrations, seed and grants, then exited 0",
      release.state === "exited" && release.exitCode === 0,
      release,
    );
    const [migrations] = await sql<{ n: string }>(
      "SELECT count(*) AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL",
    );
    check("every migration is applied", Number(migrations!.n) >= 16, migrations);
    const sessions = await sql<{ usename: string }>(
      "SELECT DISTINCT usename FROM pg_stat_activity WHERE datname = $1 AND application_name = '' AND usename <> $2",
      [DATABASE, OWNER],
    );
    check(
      "the application is connected as ccms_app",
      sessions.some((s) => s.usename === "ccms_app"),
      sessions,
    );
    for (const [name, query] of [
      ["TRUNCATE the audit log", "TRUNCATE audit_logs"],
      ["disable protection triggers", "ALTER TABLE audit_logs DISABLE TRIGGER ALL"],
    ] as const) {
      const error = await sql(query, [], appUrl).then(
        () => "allowed",
        (cause: Error) => cause.message,
      );
      check(
        `the application account cannot ${name}`,
        /permission denied|must be owner/.test(error),
        error,
      );
    }
  });

  await step("Refuses development secrets and debug settings", async () => {
    const attempts: Array<[string, string, Record<string, string>, RegExp]> = [
      ["web with debug logging", "web", { LOG_LEVEL: "debug" }, /LOG_LEVEL/],
      [
        "web with the test auth secret",
        "web",
        { AUTH_SECRET: "test-secret-test-secret-test-secret-0123456789" },
        /AUTH_SECRET/,
      ],
      ["web over plain HTTP", "web", { APP_URL: "http://localhost:3000" }, /APP_URL/],
      ["worker with the Node inspector", "worker", { NODE_OPTIONS: "--inspect" }, /NODE_INSPECT/],
      [
        "release with a development database password",
        "release",
        { APP_DB_PASSWORD: "sru_ccms" },
        /APP_DB_PASSWORD/,
      ],
      [
        "backup sending unencrypted copies off-site",
        "backup",
        { BACKUP_AGE_RECIPIENT: "" },
        /BACKUP_AGE_RECIPIENT/,
      ],
    ];
    for (const [name, service, env, expected] of attempts) {
      const container = `${PROJECT}-refusal`;
      docker(["rm", "-f", container], { allowFailure: true });
      const result = compose(
        [
          "run",
          "--rm",
          "--no-deps",
          "--name",
          container,
          ...Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]),
          service,
        ],
        { allowFailure: true, timeout: 90_000 },
      );
      docker(["rm", "-f", container], { allowFailure: true });
      check(
        `refuses to start ${name}`,
        result.status !== 0 && result.status !== null && expected.test(result.output),
        { status: result.status, output: result.output.slice(-600) },
      );
    }
  });

  await step("HTTPS through the reverse proxy", async () => {
    const health = await until("HTTPS health", async () => {
      const reply = await get("/api/health");
      return reply.status === 200 && reply;
    });
    const report = JSON.parse(health.body) as { status: string; meta: { version: string } };
    check(
      `health is ok and reports version ${VERSION}`,
      report.status === "ok" && report.meta.version === VERSION,
      report,
    );
    const login = await get("/login");
    const csp = String(login.headers["content-security-policy"]);
    check("sends HSTS", String(login.headers["strict-transport-security"]).includes("max-age="));
    check(
      "sends the production CSP with a nonce and no unsafe-eval",
      /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/.test(csp) && !csp.includes("unsafe-eval"),
      csp,
    );
    check("does not advertise the framework", login.headers["x-powered-by"] === undefined);
    const guarded = await get("/dashboard");
    const location = String(guarded.headers.location);
    check(
      "redirects to the public HTTPS address",
      guarded.status === 307 &&
        (location.startsWith(`${APP_URL}/login`) || location.startsWith("/login")),
      { status: guarded.status, location },
    );
  });

  // Master data a real installation would already have.
  Object.assign(process.env, {
    DATABASE_URL: ownerUrl,
    REDIS_URL: "redis://127.0.0.1:6379",
    LOG_LEVEL: "warn",
  });
  const { createFixtures } = await import("../e2e/support/fixtures");
  await createFixtures();
  const { prisma } = await import("@/lib/db/prisma");

  browser = await chromium.launch({
    channel: process.env.E2E_CHANNEL ?? "chrome",
    args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`],
  });

  let ticketPath = "";
  let attachmentUrl = "";

  await step("Sign-in, a ticket and an attachment over HTTPS", async () => {
    const admin = await signedIn(USERS.admin, PASSWORD).catch(() => null);
    // The fixtures leave the bootstrap password in place for the administrator.
    const adminPage = admin ?? (await signedIn(USERS.admin, secrets.SEED_ADMIN_PASSWORD));
    check("the bootstrap administrator can sign in", /\/(dashboard|profile)/.test(adminPage.url()));

    const requester = await signedIn(USERS.requester, PASSWORD);
    const cookie = (await requester.context().cookies()).find((c) =>
      c.name.endsWith("authjs.session-token"),
    );
    check(
      "the session cookie is __Secure-, Secure, HttpOnly and SameSite=Lax",
      cookie?.name === "__Secure-authjs.session-token" &&
        cookie.secure &&
        cookie.httpOnly &&
        cookie.sameSite === "Lax",
      cookie && { ...cookie, value: "…" },
    );

    ticketPath = await fileTicket(requester, "ซ้อม deploy: อัปโหลดหลักฐาน");
    await requester.setInputFiles('input[type="file"]', {
      name: "หลักฐาน.pdf",
      mimeType: "application/pdf",
      buffer: ATTACHMENT,
    });
    await requester.getByRole("button", { name: "อัปโหลด", exact: true }).click();
    await requester.getByText("อัปโหลดไฟล์เรียบร้อยแล้ว").waitFor({ timeout: 30_000 });
    const [row] = await sql<{ id: string }>("SELECT id FROM ticket_attachments");
    attachmentUrl = `/api/ticket-attachments/${row!.id}`;
    const file = await download(requester, attachmentUrl);
    check(
      `an upload through the proxy is stored in ${MODE} storage and downloads unchanged`,
      file.status === 200 && file.bytes.equals(ATTACHMENT),
      file.status,
    );

    await mailContaining(emailOf(USERS.head), "ซ้อม deploy: อัปโหลดหลักฐาน");
    check("the worker mails the unit manager", true);

    const forgot = await newPage();
    await forgot.goto("/forgot-password");
    await forgot.fill('input[name="identifier"]', USERS.resetter);
    await forgot.locator('button[type="submit"]').click();
    const mail = await mailContaining(emailOf(USERS.resetter), "reset-password");
    check(
      "the password reset link uses the public HTTPS address",
      mail.includes(`${APP_URL}/reset-password?token=`),
    );

    const spoofed = await newPage({ "X-Forwarded-For": "203.0.113.66" });
    await signIn(spoofed, USERS.staff, "Not-The-Password-1");
    const attempt = await until("the failed login record", async () => {
      const [record] = await sql<{ ip_address: string | null }>(
        "SELECT ip_address FROM login_history WHERE username_attempted = $1 AND NOT success ORDER BY created_at DESC LIMIT 1",
        [USERS.staff],
      );
      return record;
    });
    check(
      "the proxy replaces a client-supplied X-Forwarded-For",
      attempt.ip_address !== "203.0.113.66",
      attempt,
    );
  });

  await step("Background jobs run independently of the web application", async () => {
    compose(["stop", "web"]);
    const [user] = await sql<{ id: string }>("SELECT id FROM users WHERE username = $1", [
      USERS.requester,
    ]);
    await prisma.notification.create({
      data: {
        userId: user!.id,
        type: "TICKET_COMMENTED",
        category: "TICKET",
        title: "ซ้อม deploy: ส่งขณะเว็บหยุด",
        body: "ข้อความทดสอบ",
        linkPath: ticketPath,
        entityType: "ticket",
        entityId: ticketPath.split("/").at(-1)!,
        delivery: { create: {} },
      },
    });
    await mailContaining(emailOf(USERS.requester), "ซ้อม deploy: ส่งขณะเว็บหยุด");
    check(
      "with the web application stopped, the worker still delivers mail",
      services().find((s) => s.name === "web")!.state !== "running",
    );
    compose(["start", "web"]);
    await healthy("web");

    compose(["stop", "worker"]);
    const requester = await signedIn(USERS.requester, PASSWORD);
    await fileTicket(requester, "ซ้อม deploy: worker หยุด");
    check(
      "with the worker stopped, the web application keeps working",
      (await get("/api/health")).status === 200,
    );
    const down = await until(
      "the monitor to notice the stopped worker",
      async () => {
        const result = await ops(secrets.MONITORING_TOKEN);
        return result.body.alerts.some((a) => a.code === "WORKER_DOWN") && result;
      },
      150_000,
      5000,
    );
    check("the monitor reports WORKER_DOWN with HTTP 503", down.http === 503, down);
    const [pending] = await sql<{ n: string }>(
      "SELECT count(*) AS n FROM notification_deliveries WHERE status = 'PENDING'",
    );
    check("its mail waits in the outbox", Number(pending!.n) > 0, pending);
    compose(["start", "worker"]);
    await mailContaining(emailOf(USERS.head), "ซ้อม deploy: worker หยุด");
    check("the waiting mail is delivered when the worker returns", true);
    await healthy("worker");
  });

  await step("Scheduled backup, off-site copy and monitoring", async () => {
    const status = await until(
      "the monitor to be ok",
      async () => {
        const result = await ops(secrets.MONITORING_TOKEN);
        return result.body.status === "ok" && result;
      },
      180_000,
      5000,
    );
    check(
      "a new installation was backed up, copied off-site and restore-checked on its own",
      status.http === 200 &&
        status.body.backup.offsite &&
        status.body.backup.lastRestoreCheckAt !== null,
      status.body,
    );
    check("without a token the status is refused", (await get("/api/ops/status")).status === 401);

    inBackup("mkdir /backups/20200101T000000Z");
    inBackup("/opt/backup/backup.sh");
    const sets = inBackup("ls /backups").stdout;
    check("expired local sets are removed", !sets.includes("20200101T000000Z"), sets);
    const listing = inBackup(
      '. /opt/backup/lib.sh; configure_offsite_remote; rclone lsf -R "$(offsite_path)/$(basename "$(latest_backup)")"',
    ).stdout.split("\n");
    check(
      "the off-site copy holds only encrypted data files",
      listing.includes("db.dump.age") &&
        listing.includes("files.tar.age") &&
        !listing.includes("db.dump") &&
        !listing.includes("files.tar"),
      listing,
    );

    const broken = compose(
      [
        "exec",
        "-T",
        "-e",
        "BACKUP_OFFSITE_ENDPOINT=http://offsite.invalid:1",
        "backup",
        "/opt/backup/backup.sh",
      ],
      { allowFailure: true },
    );
    const warned = await ops(secrets.MONITORING_TOKEN);
    check(
      "a failed off-site copy fails the job and raises a warning",
      broken.status !== 0 && alertCodes(warned.body).includes("BACKUP_FAILED"),
      { status: broken.status, alerts: warned.body.alerts },
    );
    await sleep(1100);
    inBackup("/opt/backup/backup.sh");
    check(
      "the next good backup clears it",
      (await ops(secrets.MONITORING_TOKEN)).body.status === "ok",
    );
  });

  await step("Restore refuses unsafe or damaged input", async () => {
    const set = `/backups/${latestSet()}`;
    const target = 'RESTORE_DATABASE_URL="$BACKUP_DATABASE_URL" RESTORE_FILES_DIR=/tmp/target';
    const live = inBackup(`${target} /opt/backup/restore.sh ${set}`, true);
    check(
      "will not restore over a database that has data",
      live.status !== 0 && live.output.includes("not empty"),
      live.output,
    );

    const damaged = inBackup(
      `rm -rf /tmp/damaged && cp -r ${set} /tmp/damaged && echo x >> /tmp/damaged/db.dump && ${target} /opt/backup/restore.sh /tmp/damaged`,
      true,
    );
    check(
      "detects a damaged backup",
      damaged.status !== 0 && damaged.output.includes("checksum mismatch"),
      damaged.output,
    );

    const incomplete = inBackup(
      `rm -rf /tmp/incomplete /tmp/empty && mkdir /tmp/empty && cp -r ${set} /tmp/incomplete && tar -C /tmp/empty -cf /tmp/incomplete/files.tar . && cd /tmp/incomplete && sha256sum db.dump files.tar counts.tsv referenced.tsv meta.txt > SHA256SUMS && /opt/backup/verify-restore.sh /tmp/incomplete`,
      true,
    );
    check(
      "the restore check notices attachments missing from a backup",
      incomplete.status !== 0 && incomplete.output.includes("attachments are missing"),
      incomplete.output,
    );
    const alarm = await ops(secrets.MONITORING_TOKEN);
    check(
      "the monitor turns a failed restore check into a critical alert",
      alarm.http === 503 && alertCodes(alarm.body).includes("RESTORE_CHECK_FAILED"),
      alarm.body,
    );
    inBackup("/opt/backup/verify-restore.sh");
    check(
      "a good restore check clears it",
      (await ops(secrets.MONITORING_TOKEN)).body.status === "ok",
    );
    const leftovers = await sql(
      "SELECT datname FROM pg_database WHERE datname LIKE 'restore_check_%'",
    );
    check("restore checks leave no scratch database behind", leftovers.length === 0, leftovers);
  });

  await prisma.$disconnect();

  await step("Data survives recreating every container", async () => {
    compose(["stop", "web", "worker", "backup"]);
    compose(["exec", "-T", "redis", "redis-cli", "set", "rehearsal:marker", "kept"]);
    const before = await rowCounts();
    const ids = () => compose(["ps", "--all", "-q", "db", "redis"]).stdout.trim();
    const oldContainers = ids();
    compose(["down"]);
    compose(["up", "-d", "--no-build"]);
    await healthy("db", "redis", "web", "worker");
    check("the database and Redis containers are new", ids() !== oldContainers);
    const after = await rowCounts();
    check("row counts are unchanged", JSON.stringify(after) === JSON.stringify(before), {
      before,
      after,
    });
    check(
      "Redis kept its append-only file",
      compose(["exec", "-T", "redis", "redis-cli", "get", "rehearsal:marker"]).stdout.trim() ===
        "kept",
    );
    const requester = await signedIn(USERS.requester, PASSWORD);
    const file = await download(requester, attachmentUrl);
    check("the attachment still downloads unchanged", file.bytes.equals(ATTACHMENT), file.status);
  });

  await step("Disaster: restore from the off-site copy onto empty volumes", async () => {
    compose(["stop", "web", "worker"]);
    inBackup("/opt/backup/backup.sh");
    const set = latestSet();
    const before = await rowCounts();

    const started = Date.now();
    compose(["rm", "--stop", "--force", "web", "worker", "backup", "release", "db", "redis", "s3"]);
    for (const volume of ["pgdata", "redisdata", "appstorage", "backups", "s3data"]) {
      docker(["volume", "rm", "-f", `${PROJECT}_${volume}`]);
    }
    check("database, attachment and local backup volumes are destroyed", true);
    compose(["up", "-d", "--no-build", "db", "redis", "s3"]);
    await healthy("db", "redis");

    const restore = docker(
      [
        "compose",
        "-p",
        PROJECT,
        "--env-file",
        ENV_FILE,
        "-f",
        GENERATED_COMPOSE,
        "-f",
        "docker/.rehearsal.restore.yml",
        "-f",
        "tests/deployment/compose.rehearsal.yml",
        "run",
        "--rm",
        "--no-deps",
        "restore",
        "/opt/backup/restore.sh",
        `offsite:${set}`,
      ],
      { allowFailure: true },
    );
    check(
      "restore.sh restores the encrypted off-site set",
      restore.status === 0,
      restore.output.slice(-1500),
    );
    const restored = await rowCounts();
    check(
      "restored row counts equal the originals",
      JSON.stringify(restored) === JSON.stringify(before),
      { before, restored },
    );

    compose(["up", "-d", "--no-build"]);
    await healthy("db", "redis", "web", "worker");
    say(`  recovery time on this machine: ${Math.round((Date.now() - started) / 1000)} s`);
    const requester = await signedIn(USERS.requester, PASSWORD);
    const file = await download(requester, attachmentUrl);
    check(
      "after recovery users sign in and the attachment is identical",
      file.status === 200 && file.bytes.equals(ATTACHMENT),
      file.status,
    );
    await requester.goto(ticketPath);
    await requester.getByText("ซ้อม deploy: อัปโหลดหลักฐาน").first().waitFor();
    check("after recovery the ticket page shows the restored record", true);
    await fileTicket(requester, "ซ้อม deploy: หลังกู้คืน");
    check("after recovery new records can be written", true);
  });

  await step(`Roll back to ${PREVIOUS.version} and forward again`, async () => {
    const source = path.join(OUT, "previous");
    rmSync(source, { recursive: true, force: true });
    mkdirSync(source, { recursive: true });
    const archive = spawnSync(
      `git archive ${PREVIOUS.commit} | tar -x -C "${source.replaceAll("\\", "/")}"`,
      { shell: process.platform === "win32" ? "bash" : true, encoding: "utf8" },
    );
    check(`source of ${PREVIOUS.commit} extracted`, archive.status === 0, archive.stderr);
    for (const [target, name] of [
      ["runner", "web"],
      ["worker", "worker"],
    ] as const) {
      docker(
        [
          "build",
          "-f",
          path.join(source, "docker/Dockerfile"),
          "--target",
          target,
          "-t",
          `${IMAGE}-${name}:${PREVIOUS.version}`,
          source,
        ],
        { timeout: 30 * 60_000 },
      );
    }

    const version = async () => {
      const reply = await get("/api/health");
      return reply.status === 200
        ? (JSON.parse(reply.body) as { meta: { version: string } }).meta.version
        : "";
    };
    const switchTo = async (tag: string) => {
      compose(["up", "-d", "--no-build", "--no-deps", "web", "worker"], {
        env: { APP_VERSION: tag },
      });
      await healthy("web", "worker");
      await until(`version ${tag}`, async () => (await version()) === tag);
    };

    await switchTo(PREVIOUS.version);
    check(`the previous images run on the current database as ${PREVIOUS.version}`, true);
    const requester = await signedIn(USERS.requester, PASSWORD);
    const file = await download(requester, attachmentUrl);
    check(
      "the rolled-back version serves existing data",
      file.bytes.equals(ATTACHMENT),
      file.status,
    );
    await fileTicket(requester, "ซ้อม deploy: ระหว่าง rollback");
    check("the rolled-back version writes data with the restricted account", true);

    await switchTo(VERSION);
    check(`rolled forward to ${VERSION}`, true);
  });

  await step("Logs carry no secrets and no debug output", async () => {
    const logs = compose([
      "logs",
      "--no-color",
      "web",
      "worker",
      "backup",
      "release",
      "redis",
      "db",
    ]).output;
    const leaked = Object.entries(secrets)
      .filter(([, value]) => logs.includes(value))
      .map(([name]) => name);
    check("no secret value appears in any service log", leaked.length === 0, leaked);
    check("no debug or trace entries", !/"level":(10|20),|"level":"(debug|trace)"/.test(logs));
    check("no script errors in the browser", pageErrors.length === 0, pageErrors);
  });

  say(`\nRehearsal passed: ${passedChecks()} checks (attachment storage: ${MODE}).`);
}

/** The restore override extends the production file, so it needs the same edit. */
function generateRestoreCompose(): void {
  writeFileSync(
    "docker/.rehearsal.restore.yml",
    readFileSync("docker/docker-compose.restore.yml", "utf8").replace(
      "file: docker-compose.prod.yml",
      "file: .rehearsal.generated.yml",
    ),
  );
}

function cleanUp(): void {
  if (process.env.DEPLOY_KEEP === "1") return;
  compose(["down", "--volumes", "--remove-orphans"], { allowFailure: true });
  for (const file of [GENERATED_COMPOSE, "docker/.rehearsal.restore.yml"]) {
    rmSync(file, { force: true });
  }
  rmSync(ENV_FILE, { force: true });
  rmSync(IDENTITY_DIR, { recursive: true, force: true });
}

generateRestoreCompose();
main()
  .then(() => {
    cleanUp();
    process.exit(0);
  })
  .catch((error: unknown) => {
    say(`\nRehearsal FAILED after ${passedChecks()} checks: ${String(error)}`);
    const logs = compose(["logs", "--no-color", "--tail", "40"], { allowFailure: true }).output;
    writeFileSync(path.join(OUT, `failure-${MODE}.log`), logs);
    cleanUp();
    process.exit(1);
  })
  .finally(() => void browser?.close());
