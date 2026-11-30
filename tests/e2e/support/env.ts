/** Settings shared by the E2E stack and the specs. Scratch services only. */
import path from "node:path";

export const APP_PORT = 3107;
/** Readiness and the captured mailbox. */
export const CONTROL_PORT = 3108;

export const BASE_URL = `http://localhost:${APP_PORT}`;
export const CONTROL_URL = `http://localhost:${CONTROL_PORT}`;

export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/sru_ccms_e2e";
export const REDIS_URL = process.env.E2E_REDIS_URL ?? "redis://127.0.0.1:6379/13";

/** Only used against the scratch database that is dropped on every run. */
export const PASSWORD = "E2e-Scratch-Pass-7291";

export const OUTPUT_DIR = path.resolve(".e2e-output");

export const USERS = {
  admin: "e2eadmin",
  head: "e2ehead",
  staff: "e2estaff",
  requester: "e2erequester",
  resetter: "e2eresetter",
} as const;

export const emailOf = (username: string): string => `${username}@sru.ac.th`;
