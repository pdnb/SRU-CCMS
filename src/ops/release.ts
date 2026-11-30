/**
 * The release job, run once per deployment before the web application and the
 * worker start: preflight, migrations, reference data, database privileges.
 * Any failure exits non-zero, which keeps the new version from starting.
 */
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { applyAppRole } from "@/lib/deploy/db-app-role";
import { enforcePreflight } from "@/lib/deploy/preflight";

const say = (message: string) => process.stdout.write(`Release: ${message}\n`);

function run(title: string, script: string, args: string[]): void {
  say(title);
  const result = spawnSync(process.execPath, [script, ...args], { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${title} failed`);
}

async function main(): Promise<void> {
  enforcePreflight("release");

  const role = process.env.APP_DB_USER?.trim() || "ccms_app";
  const password = process.env.APP_DB_PASSWORD ?? "";
  if (!password) throw new Error("APP_DB_PASSWORD is required");

  run("applying migrations", "node_modules/prisma/build/index.js", ["migrate", "deploy"]);
  run("seeding reference data", "node_modules/tsx/dist/cli.mjs", ["prisma/seed.ts"]);

  say(`granting privileges to ${role}`);
  const owner = new Client({ connectionString: process.env.DATABASE_URL });
  await owner.connect();
  try {
    await applyAppRole(owner, { role, password });
  } finally {
    await owner.end();
  }
  say("completed");
}

main().catch((error: unknown) => {
  console.error(`Release failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exit(1);
});
