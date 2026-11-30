/**
 * The web application and the worker connect with an account that can change
 * data but not the structure that protects it (closes known issue 19).
 */
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyAppRole } from "@/lib/deploy/db-app-role";

const roleName = `ccms_app_t${randomBytes(4).toString("hex")}`;
const password = `Aa1-${randomBytes(18).toString("base64url")}`;
const ownerUrl = process.env.DATABASE_URL!;

function appUrl(secret: string): string {
  const url = new URL(ownerUrl);
  url.username = roleName;
  url.password = secret;
  return url.toString();
}

async function connect(connectionString: string): Promise<Client> {
  const client = new Client({ connectionString });
  await client.connect();
  return client;
}

let owner: Client;
let app: Client;

const refused = (sql: string) =>
  expect(app.query(sql)).rejects.toThrow(/permission denied|must be owner/);

beforeAll(async () => {
  owner = await connect(ownerUrl);
  await owner.query("CREATE TABLE IF NOT EXISTS _prisma_migrations (id text PRIMARY KEY)");
  await applyAppRole(owner, { role: roleName, password });
  app = await connect(appUrl(password));
});

afterAll(async () => {
  await app?.end();
  await owner.query("DROP TABLE IF EXISTS _prisma_migrations, phase9_later_table");
  await owner.query(`DROP OWNED BY "${roleName}"`);
  await owner.query(`DROP ROLE "${roleName}"`);
  await owner.end();
});

describe("application database role", () => {
  it("reads and writes application data", async () => {
    const key = `phase9.role.${roleName}`;
    await app.query(
      "INSERT INTO system_settings (id, key, value, updated_at) VALUES (uuidv7(), $1, '1', now())",
      [key],
    );
    await app.query("UPDATE system_settings SET value = '2' WHERE key = $1", [key]);
    const read = await app.query("SELECT value FROM system_settings WHERE key = $1", [key]);
    expect(read.rows).toEqual([{ value: 2 }]);
    await app.query("DELETE FROM system_settings WHERE key = $1", [key]);
  });

  it("takes row and advisory locks, as the services do", async () => {
    await app.query("BEGIN");
    await app.query("SELECT pg_advisory_xact_lock(1)");
    await app.query("SELECT id FROM users FOR UPDATE");
    await app.query("ROLLBACK");
  });

  it.each([
    ["empty a protected history table", "TRUNCATE audit_logs"],
    ["switch the protection triggers off", "ALTER TABLE audit_logs DISABLE TRIGGER ALL"],
    ["drop a table", "DROP TABLE audit_logs"],
    ["create a table", "CREATE TABLE phase9_intruder (id int)"],
    ["rewrite the migration history", "DELETE FROM _prisma_migrations"],
  ])("cannot %s", async (_name, sql) => {
    await refused(sql);
  });

  it("is not a superuser and cannot create roles or databases", async () => {
    const result = await owner.query(
      "SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = $1",
      [roleName],
    );
    expect(result.rows).toEqual([{ rolsuper: false, rolcreatedb: false, rolcreaterole: false }]);
  });

  it("covers tables that a later migration creates", async () => {
    await owner.query("CREATE TABLE phase9_later_table (id int)");
    await app.query("INSERT INTO phase9_later_table VALUES (1)");
    await refused("TRUNCATE phase9_later_table");
  });

  it("runs again on every release and rotates the password", async () => {
    const rotated = `Bb2-${randomBytes(18).toString("base64url")}'";--`;

    await applyAppRole(owner, { role: roleName, password: rotated });

    const fresh = await connect(appUrl(rotated));
    await fresh.end();
    await expect(connect(appUrl(password))).rejects.toThrow(/password authentication failed/);
  });

  it("rejects a role name that is not a plain identifier", async () => {
    await expect(
      applyAppRole(owner, { role: 'x"; DROP TABLE users; --', password }),
    ).rejects.toThrow(/role name/i);
  });
});
