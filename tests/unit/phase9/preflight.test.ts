/**
 * Phase 9 acceptance: "Production environment has no development secrets or
 * debug settings". The preflight is what refuses to start such a deployment.
 */
import { describe, expect, it } from "vitest";
import { inspectProductionEnv, preflight, type ServiceRole } from "@/lib/deploy/preflight";

const GOOD = {
  NODE_ENV: "production",
  APP_URL: "https://ccms.sru.ac.th",
  AUTH_SECRET: "Qm7xZp2Lr9Tv4Wc8Ny3Bk6Hd1Fs5Ga0Je-uR_iOqPaSd",
  DATABASE_URL: "postgresql://ccms_app:V9r2mQx7Lp4Tn8Wc3Zk6@db:5432/sru_ccms?schema=public",
  APP_DB_PASSWORD: "V9r2mQx7Lp4Tn8Wc3Zk6",
  REDIS_URL: "redis://:H6d1Fs5Ga0JeUr8iOqPa2@redis:6379",
  LOG_LEVEL: "info",
  STORAGE_DRIVER: "s3",
  S3_BUCKET: "sru-ccms",
  S3_ACCESS_KEY_ID: "AK7Q2M9XPL4TNW8C",
  S3_SECRET_ACCESS_KEY: "b3Kz8Rm2Vq7Xn4Lp9Tc6Wd1Fh5Js0Ga",
  SMTP_HOST: "smtp.sru.ac.th",
};

/** The release job connects as the database owner, not as the application. */
const GOOD_RELEASE = {
  ...GOOD,
  DATABASE_URL: "postgresql://ccms_owner:Zt5Nq8Wm3Xk7Rp2Lv9Hd4@db:5432/sru_ccms?schema=public",
};

const errors = (env: Record<string, string | undefined>, role: ServiceRole = "web") =>
  inspectProductionEnv(env, role)
    .filter((finding) => finding.level === "error")
    .map((finding) => finding.code);

const warnings = (env: Record<string, string | undefined>, role: ServiceRole = "web") =>
  inspectProductionEnv(env, role)
    .filter((finding) => finding.level === "warning")
    .map((finding) => finding.code);

describe("production preflight", () => {
  it("accepts a complete production environment", () => {
    expect(inspectProductionEnv(GOOD, "web")).toEqual([]);
    expect(inspectProductionEnv(GOOD, "worker")).toEqual([]);
    expect(inspectProductionEnv(GOOD_RELEASE, "release")).toEqual([]);
  });

  it.each([
    ["development mode", { NODE_ENV: "development" }, "NODE_ENV"],
    ["plain HTTP", { APP_URL: "http://ccms.sru.ac.th" }, "APP_URL"],
    ["localhost", { APP_URL: "https://localhost:3000" }, "APP_URL"],
    ["the documentation domain", { APP_URL: "https://ccms.example.ac.th" }, "APP_URL"],
    ["no APP_URL", { APP_URL: undefined }, "APP_URL"],
    ["no auth secret", { AUTH_SECRET: "" }, "AUTH_SECRET"],
    ["a short auth secret", { AUTH_SECRET: "Qm7xZp2Lr9Tv4Wc8" }, "AUTH_SECRET"],
    [
      "the E2E auth secret",
      { AUTH_SECRET: "e2e-scratch-secret-0123456789-0123456789-abc" },
      "AUTH_SECRET",
    ],
    [
      "the test auth secret",
      { AUTH_SECRET: "test-secret-test-secret-test-secret-0123456789" },
      "AUTH_SECRET",
    ],
    ["a repeated character", { AUTH_SECRET: "a".repeat(48) }, "AUTH_SECRET"],
    ["a template value", { AUTH_SECRET: "<random 32+ bytes, replace before use>" }, "AUTH_SECRET"],
    [
      "the compose database password",
      { DATABASE_URL: "postgresql://sru_ccms:sru_ccms@db:5432/sru_ccms" },
      "DATABASE_PASSWORD",
    ],
    [
      "a database without a password",
      { DATABASE_URL: "postgresql://ccms_app@db:5432/sru_ccms" },
      "DATABASE_PASSWORD",
    ],
    [
      "the application running as the postgres superuser",
      { DATABASE_URL: "postgresql://postgres:V9r2mQx7Lp4Tn8Wc3Zk6@db:5432/sru_ccms" },
      "DATABASE_SUPERUSER",
    ],
    ["a malformed database URL", { DATABASE_URL: "not a url" }, "DATABASE_URL"],
    ["Redis without a password", { REDIS_URL: "redis://redis:6379" }, "REDIS_PASSWORD"],
    ["a short Redis password", { REDIS_URL: "redis://:redis@redis:6379" }, "REDIS_PASSWORD"],
    ["debug logging", { LOG_LEVEL: "debug" }, "LOG_LEVEL"],
    ["trace logging", { LOG_LEVEL: "trace" }, "LOG_LEVEL"],
    ["the Node inspector", { NODE_OPTIONS: "--inspect=0.0.0.0:9229" }, "NODE_INSPECT"],
    ["TLS verification off", { NODE_TLS_REJECT_UNAUTHORIZED: "0" }, "TLS_VERIFICATION"],
    ["library debug output", { DEBUG: "ioredis:*" }, "DEBUG"],
    ["no storage choice", { STORAGE_DRIVER: "", S3_BUCKET: "" }, "STORAGE"],
    ["example S3 credentials", { S3_SECRET_ACCESS_KEY: "testsecret123" }, "S3_CREDENTIALS"],
    ["a development mail sink", { SMTP_HOST: "mailpit" }, "SMTP_HOST"],
    ["a mail server on loopback", { SMTP_HOST: "127.0.0.1" }, "SMTP_HOST"],
    ["an SMTP user without password", { SMTP_USER: "ccms", SMTP_PASSWORD: "" }, "SMTP_AUTH"],
    ["half of the Google settings", { AUTH_GOOGLE_ID: "123.apps" }, "GOOGLE_OAUTH"],
    ["a different Auth.js URL", { AUTH_URL: "http://web:3000" }, "AUTH_URL"],
    ["a weak monitoring token", { MONITORING_TOKEN: "monitor" }, "MONITORING_TOKEN"],
  ])("refuses %s", (_name, override, code) => {
    expect(errors({ ...GOOD, ...override })).toContain(code);
  });

  it("never repeats a secret value in a message", () => {
    const secrets = {
      AUTH_SECRET: "short-but-private-value",
      DATABASE_URL: "postgresql://ccms_app:hunter2-private@db:5432/x",
      REDIS_URL: "redis://:redis-private@redis:6379",
      S3_SECRET_ACCESS_KEY: "testsecret123",
      MONITORING_TOKEN: "monitor-private",
      SEED_ADMIN_PASSWORD: "Admin@12345",
    };
    const text = JSON.stringify([
      ...inspectProductionEnv({ ...GOOD, ...secrets }, "web"),
      ...inspectProductionEnv({ ...GOOD, ...secrets }, "release"),
    ]);

    for (const value of [
      "short-but-private-value",
      "hunter2-private",
      "redis-private",
      "testsecret123",
      "monitor-private",
      "Admin@12345",
    ]) {
      expect(text).not.toContain(value);
    }
  });

  it("only asks each service for the settings it uses", () => {
    // The release job holds the owner account and needs no web settings.
    const release = {
      NODE_ENV: "production",
      DATABASE_URL: GOOD_RELEASE.DATABASE_URL,
      APP_DB_PASSWORD: GOOD.APP_DB_PASSWORD,
      LOG_LEVEL: "info",
    };
    expect(errors(release, "release")).toEqual([]);
  });

  it("lets the database owner be named postgres for the release job only", () => {
    const url = "postgresql://postgres:Zt5Nq8Wm3Xk7Rp2Lv9Hd4@db:5432/sru_ccms";
    expect(errors({ ...GOOD_RELEASE, DATABASE_URL: url }, "release")).toEqual([]);
  });

  it.each([
    ["no application database password", { APP_DB_PASSWORD: "" }, "APP_DB_PASSWORD"],
    ["a weak application password", { APP_DB_PASSWORD: "sru_ccms" }, "APP_DB_PASSWORD"],
    [
      "the owner password reused for the application",
      { APP_DB_PASSWORD: "Zt5Nq8Wm3Xk7Rp2Lv9Hd4" },
      "APP_DB_PASSWORD",
    ],
    [
      "a bootstrap password copied from the README",
      { SEED_ADMIN_PASSWORD: "Admin@12345" },
      "SEED_ADMIN_PASSWORD",
    ],
    ["a short bootstrap password", { SEED_ADMIN_PASSWORD: "Ab1!xyz" }, "SEED_ADMIN_PASSWORD"],
  ])("refuses a release with %s", (_name, override, code) => {
    expect(errors({ ...GOOD_RELEASE, ...override }, "release")).toContain(code);
  });

  it("warns about choices that are allowed but risky", () => {
    expect(warnings({ ...GOOD, SMTP_HOST: "" })).toContain("SMTP_DISABLED");
    expect(
      warnings({
        ...GOOD,
        AUTH_GOOGLE_ID: "1",
        AUTH_GOOGLE_SECRET: "2",
        AUTH_GOOGLE_AUTO_PROVISION: "true",
      }),
    ).toContain("GOOGLE_AUTO_PROVISION");
    expect(warnings({ ...GOOD, SEED_ADMIN_PASSWORD: "Kp7!vN2qLx9#Rm4t" })).toContain(
      "SEED_PASSWORD_PRESENT",
    );
    expect(warnings({ ...GOOD_RELEASE, SEED_RESET_ROLE_PERMISSIONS: "true" }, "release")).toContain(
      "SEED_RESET_ROLE_PERMISSIONS",
    );
  });

  describe("decision to start", () => {
    const broken = { ...GOOD, LOG_LEVEL: "debug" };

    it("blocks a production process with errors by default", () => {
      expect(preflight(broken, "web").canStart).toBe(false);
      expect(preflight({ ...broken, PREFLIGHT_MODE: "anything" }, "web").canStart).toBe(false);
    });

    it("starts with warnings only", () => {
      expect(preflight({ ...GOOD, SMTP_HOST: "" }, "web").canStart).toBe(true);
    });

    it("can be relaxed explicitly for scratch stacks, keeping the findings", () => {
      const result = preflight({ ...broken, PREFLIGHT_MODE: "warn" }, "web");
      expect(result.canStart).toBe(true);
      expect(result.findings.map((finding) => finding.code)).toContain("LOG_LEVEL");
    });

    it("does not apply outside production", () => {
      for (const NODE_ENV of ["development", "test", undefined]) {
        expect(preflight({ NODE_ENV }, "web")).toEqual({ canStart: true, findings: [] });
      }
    });
  });
});
