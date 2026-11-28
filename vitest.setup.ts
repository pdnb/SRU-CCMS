import os from "node:os";
import path from "node:path";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

const testEnv = process.env as Record<string, string | undefined>;

// Deterministic environment for the test suite. Integration tests run against a
// dedicated `sru_ccms_test` database (provisioned by the global setup), and a
// dedicated Redis database index so they never touch development data.
testEnv.NODE_ENV = "test";
testEnv.APP_URL = "http://localhost:3000";
testEnv.APP_TIMEZONE = "Asia/Bangkok";
testEnv.LOG_LEVEL = "error";
testEnv.DATABASE_URL =
  testEnv.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:5432/sru_ccms_test?schema=public";
testEnv.REDIS_URL = testEnv.TEST_REDIS_URL ?? "redis://127.0.0.1:6379/15";
testEnv.AUTH_SECRET = testEnv.TEST_AUTH_SECRET ?? "test-secret-test-secret-test-secret-0123456789";
testEnv.ALLOWED_EMAIL_DOMAINS = "sru.ac.th";
testEnv.AUTH_GOOGLE_AUTO_PROVISION = "false";
// Uploads made by tests must never land in the project directory.
testEnv.STORAGE_DRIVER = "local";
testEnv.STORAGE_LOCAL_DIR = path.join(os.tmpdir(), "sru-ccms-test-storage");

afterEach(() => {
  cleanup();
});
