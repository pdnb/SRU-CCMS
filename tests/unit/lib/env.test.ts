import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/validation/env";

const base = {
  NODE_ENV: "test",
  APP_URL: "http://localhost:3000",
  APP_TIMEZONE: "Asia/Bangkok",
  DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/db",
  REDIS_URL: "redis://127.0.0.1:6379",
  LOG_LEVEL: "error",
};

describe("parseEnv", () => {
  it("treats empty optional variables as not configured", () => {
    const env = parseEnv({
      ...base,
      AUTH_SECRET: "",
      AUTH_GOOGLE_ID: "",
      AUTH_GOOGLE_SECRET: "",
      ALLOWED_EMAILS: "",
      DENIED_EMAILS: "",
      S3_ENDPOINT: "",
      S3_REGION: "",
    });

    expect(env.AUTH_SECRET).toBeUndefined();
    expect(env.AUTH_GOOGLE_ID).toBeUndefined();
    expect(env.AUTH_GOOGLE_SECRET).toBeUndefined();
    expect(env.ALLOWED_EMAILS).toBeUndefined();
    expect(env.DENIED_EMAILS).toBeUndefined();
    expect(env.S3_ENDPOINT).toBeUndefined();
    expect(env.S3_REGION).toBeUndefined();
  });

  it("keeps configured optional values", () => {
    const env = parseEnv({
      ...base,
      AUTH_SECRET: "a".repeat(64),
      AUTH_GOOGLE_ID: "client-id",
      AUTH_GOOGLE_SECRET: "client-secret",
      ALLOWED_EMAILS: "a@sru.ac.th,b@sru.ac.th",
    });

    expect(env.AUTH_SECRET).toBe("a".repeat(64));
    expect(env.AUTH_GOOGLE_ID).toBe("client-id");
    expect(env.ALLOWED_EMAILS).toBe("a@sru.ac.th,b@sru.ac.th");
  });

  it("applies defaults for optional configuration", () => {
    const env = parseEnv(base);

    expect(env.ALLOWED_EMAIL_DOMAINS).toBe("sru.ac.th");
    expect(env.AUTH_GOOGLE_AUTO_PROVISION).toBe("false");
    expect(env.AUTH_GOOGLE_ID).toBeUndefined();
  });

  it("rejects a too-short AUTH_SECRET", () => {
    expect(() => parseEnv({ ...base, AUTH_SECRET: "too-short" })).toThrow(/AUTH_SECRET/);
  });

  it("rejects a missing required DATABASE_URL", () => {
    const withoutDatabase = { ...base, DATABASE_URL: "" };
    expect(() => parseEnv(withoutDatabase)).toThrow(/DATABASE_URL/);
  });

  it("rejects an invalid APP_URL", () => {
    expect(() => parseEnv({ ...base, APP_URL: "not-a-url" })).toThrow(/APP_URL/);
  });
});
