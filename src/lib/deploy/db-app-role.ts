/**
 * The database account of the web application and the worker: it reads and
 * writes rows, but cannot truncate or alter tables or disable the triggers that
 * keep history append-only (ADR-0011 §3).
 */

export interface SqlClient {
  query(text: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

/**
 * Creates or updates the role. Run by the database owner after migrations, on
 * every release; objects that owner creates later are covered too.
 */
export async function applyAppRole(
  owner: SqlClient,
  { role, password }: { role: string; password: string },
): Promise<void> {
  if (!ROLE_NAME.test(role)) throw new Error("The role name must be a plain lowercase identifier.");
  if (!password) throw new Error("A password is required for the application role.");

  const { rows } = await owner.query(
    "SELECT current_user AS owner, format('%L', $1::text) AS password, format('%I', current_database()) AS database, EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $2) AS present, to_regclass('public._prisma_migrations') IS NOT NULL AS has_history",
    [password, role],
  );
  const state = rows[0] as {
    owner: string;
    password: string;
    database: string;
    present: boolean;
    has_history: boolean;
  };
  // Restricting the account that is running this would lock the release out.
  if (state.owner === role) {
    throw new Error("The application role name must differ from the database owner.");
  }

  const name = `"${role}"`;
  const statements = [
    ...(state.present ? [] : [`CREATE ROLE ${name}`]),
    // ALTER ROLE takes no parameters; PostgreSQL quoted the password above.
    `ALTER ROLE ${name} WITH LOGIN PASSWORD ${state.password}`,
    `GRANT CONNECT ON DATABASE ${state.database} TO ${name}`,
    `GRANT USAGE ON SCHEMA public TO ${name}`,
    `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${name}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${name}`,
    `GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${name}`,
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${name}`,
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${name}`,
    ...(state.has_history ? [`REVOKE ALL ON TABLE public._prisma_migrations FROM ${name}`] : []),
  ];

  await owner.query("BEGIN");
  try {
    for (const statement of statements) await owner.query(statement);
    await owner.query("COMMIT");
  } catch (error) {
    await owner.query("ROLLBACK");
    throw error;
  }
}
