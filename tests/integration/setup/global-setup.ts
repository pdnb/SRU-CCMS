import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:5432/sru_ccms_test?schema=public";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../../prisma/migrations", import.meta.url));

function databaseNameFromUrl(url: string): string {
  const parsed = new URL(url);
  return parsed.pathname.replace(/^\//, "") || "postgres";
}

function adminUrl(url: string): string {
  const parsed = new URL(url);
  parsed.pathname = "/postgres";
  return parsed.toString();
}

async function ensureDatabase(): Promise<void> {
  const admin = new Client({ connectionString: adminUrl(TEST_DATABASE_URL) });
  await admin.connect();

  try {
    const dbName = databaseNameFromUrl(TEST_DATABASE_URL);
    const result = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);

    if (result.rowCount === 0) {
      // Identifier is safe: it is derived from the URL, not user input.
      await admin.query(`CREATE DATABASE "${dbName.replaceAll('"', '""')}"`);
    }
  } finally {
    await admin.end();
  }
}

async function applyMigrations(): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();

  try {
    // Rebuild the schema from scratch so tests start from a known, clean state.
    await client.query("DROP SCHEMA public CASCADE");
    await client.query("CREATE SCHEMA public");

    const migrationDirs = readdirSync(MIGRATIONS_DIR)
      .filter((name) => /^\d+_/.test(name))
      .sort();

    for (const dir of migrationDirs) {
      const sqlPath = path.join(MIGRATIONS_DIR, dir, "migration.sql");
      const sql = readFileSync(sqlPath, "utf8");
      await client.query(sql);
    }
  } finally {
    await client.end();
  }
}

export default async function globalSetup(): Promise<void> {
  try {
    await ensureDatabase();
    await applyMigrations();
  } catch (error) {
    // Fail loudly: integration tests require a reachable PostgreSQL instance.
    console.error("Integration test database setup failed:", error);
    throw error;
  }
}
