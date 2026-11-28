import "server-only";
import { z } from "zod";

/**
 * Server-side environment validation.
 * Fails fast with an aggregated, secret-free error message.
 * Never import this module from client components.
 *
 * Optional variables are commonly left as empty strings in `.env`
 * (e.g. `AUTH_GOOGLE_ID=`). An empty string means "not configured", not an
 * invalid value, so it is normalised to `undefined` before validation.
 */
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim().length === 0 ? undefined : value;

const optionalString = (schema: z.ZodType<string>) =>
  z.preprocess(emptyToUndefined, schema.optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  APP_TIMEZONE: z.string().min(1).default("Asia/Bangkok"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().min(1, "REDIS_URL is required"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

  // Phase 2 — Authentication
  AUTH_SECRET: optionalString(z.string().min(32)),
  AUTH_GOOGLE_ID: optionalString(z.string().min(1)),
  AUTH_GOOGLE_SECRET: optionalString(z.string().min(1)),
  AUTH_GOOGLE_AUTO_PROVISION: z.enum(["true", "false"]).default("false"),
  ALLOWED_EMAIL_DOMAINS: z.string().default("sru.ac.th"),
  ALLOWED_EMAILS: optionalString(z.string()),
  DENIED_EMAILS: optionalString(z.string()),

  // Phase 4 — Attachment storage (see src/lib/storage/config.ts)
  STORAGE_DRIVER: z.preprocess(emptyToUndefined, z.enum(["local", "s3"]).optional()),
  STORAGE_LOCAL_DIR: optionalString(z.string()),
  S3_ENDPOINT: z.preprocess(emptyToUndefined, z.url().optional()),
  S3_REGION: optionalString(z.string()),
  S3_BUCKET: optionalString(z.string()),
  S3_ACCESS_KEY_ID: optionalString(z.string()),
  S3_SECRET_ACCESS_KEY: optionalString(z.string()),
  S3_FORCE_PATH_STYLE: optionalString(z.string()),
});

export type ParsedEnv = z.infer<typeof envSchema>;

/**
 * Validates an environment map. Exported for unit tests so the parsing rules can
 * be verified without mutating the real process environment.
 */
export function parseEnv(source: Record<string, string | undefined>): ParsedEnv {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment variables: ${details}`);
  }

  return parsed.data;
}

export const env: ParsedEnv = parseEnv(process.env);
export type Env = typeof env;
