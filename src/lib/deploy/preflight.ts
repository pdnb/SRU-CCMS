/**
 * Refuses to start a production process with development secrets or debug
 * settings (ADR-0011 §5). Pure apart from `enforcePreflight`, and free of other
 * application imports so that it runs before the environment is parsed.
 * Messages name the setting and never repeat its value.
 */
import { resolveStorageConfig } from "@/lib/storage/config";

export type ServiceRole = "web" | "worker" | "release";

export interface Finding {
  code: string;
  level: "error" | "warning";
  message: string;
}

type Source = Readonly<Record<string, string | undefined>>;

/** Values that appear in this repository or in common defaults. */
const KNOWN_VALUES = new Set([
  "sru_ccms",
  "postgres",
  "password",
  "admin",
  "redis",
  "build",
  "placeholder",
  "testkey",
  "testsecret123",
  "minioadmin",
  "admin@12345",
]);

const TEMPLATE_TEXT =
  /change[-_ ]?me|replace|example|placeholder|scratch|test[-_ ]?secret|dev[-_ ]?secret|[<>]/i;

const SECRET_MIN = 16;
const LONG_SECRET_MIN = 32;
const BOOTSTRAP_PASSWORD_MIN = 12;

function isWeak(value: string, minimum: number): boolean {
  return (
    value.length < minimum ||
    KNOWN_VALUES.has(value.toLowerCase()) ||
    TEMPLATE_TEXT.test(value) ||
    new Set(value).size < 8
  );
}

function isWeakBootstrapPassword(value: string): boolean {
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((rule) => rule.test(value));
  return isWeak(value, BOOTSTRAP_PASSWORD_MIN) || classes.length < 3;
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

const isLoopback = (host: string) =>
  host === "localhost" ||
  host.endsWith(".localhost") ||
  host.startsWith("127.") ||
  host === "0.0.0.0" ||
  host === "[::1]" ||
  host === "::1";

export function inspectProductionEnv(env: Source, role: ServiceRole): Finding[] {
  const findings: Finding[] = [];
  const value = (name: string) => env[name]?.trim() ?? "";
  const error = (code: string, message: string) => findings.push({ code, level: "error", message });
  const warning = (code: string, message: string) =>
    findings.push({ code, level: "warning", message });

  // --- debug settings, every service ---------------------------------------
  if (value("NODE_ENV") !== "production") error("NODE_ENV", "NODE_ENV must be production.");
  if (["debug", "trace"].includes(value("LOG_LEVEL"))) {
    error("LOG_LEVEL", "LOG_LEVEL must not be debug or trace.");
  }
  if (/--inspect/.test(value("NODE_OPTIONS"))) {
    error("NODE_INSPECT", "NODE_OPTIONS must not enable the Node.js inspector.");
  }
  if (value("NODE_TLS_REJECT_UNAUTHORIZED") === "0") {
    error("TLS_VERIFICATION", "NODE_TLS_REJECT_UNAUTHORIZED=0 disables TLS verification.");
  }
  if (value("DEBUG")) error("DEBUG", "DEBUG enables library debug output.");

  // --- database --------------------------------------------------------------
  const database = parseUrl(value("DATABASE_URL"));
  const databasePassword = database ? safeDecode(database.password) : "";
  if (!database || !/^postgres(ql)?:$/.test(database.protocol)) {
    error(
      "DATABASE_URL",
      "DATABASE_URL must be a PostgreSQL URL (use letters and digits in passwords).",
    );
  } else {
    if (isWeak(databasePassword, SECRET_MIN)) {
      error(
        "DATABASE_PASSWORD",
        `The database password must be random, at least ${SECRET_MIN} characters.`,
      );
    }
    if (role !== "release" && database.username === "postgres") {
      error("DATABASE_SUPERUSER", "The application must not connect as the postgres superuser.");
    }
  }

  if (role === "release") {
    const applicationPassword = value("APP_DB_PASSWORD");
    if (isWeak(applicationPassword, SECRET_MIN) || applicationPassword === databasePassword) {
      error(
        "APP_DB_PASSWORD",
        `APP_DB_PASSWORD must be random, at least ${SECRET_MIN} characters, and differ from the owner password.`,
      );
    }
    const bootstrap = value("SEED_ADMIN_PASSWORD");
    if (bootstrap && isWeakBootstrapPassword(bootstrap)) {
      error(
        "SEED_ADMIN_PASSWORD",
        `SEED_ADMIN_PASSWORD must be at least ${BOOTSTRAP_PASSWORD_MIN} characters of three kinds and not an example.`,
      );
    }
    if (value("SEED_RESET_ROLE_PERMISSIONS") === "true") {
      warning(
        "SEED_RESET_ROLE_PERMISSIONS",
        "This release replaces administrators' role permission changes with the defaults.",
      );
    }
    return findings;
  }

  // --- web application and worker --------------------------------------------
  const appUrl = parseUrl(value("APP_URL"));
  if (
    !appUrl ||
    appUrl.protocol !== "https:" ||
    isLoopback(appUrl.hostname) ||
    appUrl.hostname.includes("example")
  ) {
    error("APP_URL", "APP_URL must be the public https:// address of this installation.");
  }
  if (value("AUTH_URL") && parseUrl(value("AUTH_URL"))?.origin !== appUrl?.origin) {
    error("AUTH_URL", "AUTH_URL must have the same origin as APP_URL, or be left unset.");
  }
  if (isWeak(value("AUTH_SECRET"), LONG_SECRET_MIN)) {
    error("AUTH_SECRET", `AUTH_SECRET must be random, at least ${LONG_SECRET_MIN} characters.`);
  }

  const redis = parseUrl(value("REDIS_URL"));
  if (!redis || isWeak(safeDecode(redis.password), SECRET_MIN)) {
    error(
      "REDIS_PASSWORD",
      `REDIS_URL must carry a random password of at least ${SECRET_MIN} characters.`,
    );
  }

  try {
    const storage = resolveStorageConfig(env);
    if (
      storage.driver === "s3" &&
      storage.credentials &&
      isWeak(storage.credentials.secretAccessKey, SECRET_MIN)
    ) {
      error("S3_CREDENTIALS", "The S3 secret key looks like a development or example value.");
    }
  } catch (cause) {
    error("STORAGE", (cause as Error).message);
  }

  const smtp = value("SMTP_HOST").toLowerCase();
  if (!smtp) {
    warning(
      "SMTP_DISABLED",
      "SMTP_HOST is empty: no email notifications and no password reset by email.",
    );
  } else if (/mailpit|mailhog|maildev/.test(smtp) || isLoopback(smtp)) {
    error("SMTP_HOST", "SMTP_HOST points at a development mail sink or at the container itself.");
  }
  if (value("SMTP_USER") && !value("SMTP_PASSWORD")) {
    error("SMTP_AUTH", "SMTP_USER is set without SMTP_PASSWORD.");
  }

  if (Boolean(value("AUTH_GOOGLE_ID")) !== Boolean(value("AUTH_GOOGLE_SECRET"))) {
    error("GOOGLE_OAUTH", "AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET must be set together.");
  }
  if (value("AUTH_GOOGLE_AUTO_PROVISION") === "true") {
    warning(
      "GOOGLE_AUTO_PROVISION",
      "Any allowed Google account creates itself a user. Confirm this is approved policy.",
    );
  }

  const monitoring = value("MONITORING_TOKEN");
  if (role === "web" && monitoring && isWeak(monitoring, LONG_SECRET_MIN)) {
    error(
      "MONITORING_TOKEN",
      `MONITORING_TOKEN must be random, at least ${LONG_SECRET_MIN} characters, or empty.`,
    );
  }
  if (value("SEED_ADMIN_PASSWORD")) {
    warning(
      "SEED_PASSWORD_PRESENT",
      "SEED_ADMIN_PASSWORD is only for the release job. Remove it from this service.",
    );
  }

  return findings;
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export interface PreflightResult {
  canStart: boolean;
  findings: Finding[];
}

export function preflight(env: Source, role: ServiceRole): PreflightResult {
  if (env.NODE_ENV !== "production") return { canStart: true, findings: [] };

  const findings = inspectProductionEnv(env, role);
  // Only the exact word relaxes it; anything else keeps it strict.
  const relaxed = env.PREFLIGHT_MODE === "warn";
  return {
    canStart: relaxed || findings.every((finding) => finding.level !== "error"),
    findings,
  };
}

/** Prints the findings as log lines and ends the process if it must not start. */
export function enforcePreflight(role: ServiceRole, env: Source = process.env): void {
  const { canStart, findings } = preflight(env, role);

  for (const finding of findings) {
    const line = JSON.stringify({
      level: finding.level === "error" ? "error" : "warn",
      time: new Date().toISOString(),
      app: "sru-ccms",
      check: "preflight",
      service: role,
      code: finding.code,
      msg: finding.message,
    });
    process.stdout.write(`${line}\n`);
  }

  if (!canStart) {
    console.error(`Preflight failed: the ${role} service will not start with these settings.`);
    process.exit(1);
  }
}
