import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma CLI configuration (Prisma ORM 7+).
 * DATABASE_URL is consumed by the CLI for migrations; the runtime client
 * receives its connection through the pg driver adapter (see src/lib/db/prisma.ts).
 *
 * The placeholder fallback keeps code generation/typechecking possible in
 * environments without a database (CI, Docker builder). Commands that actually
 * connect (migrate, db pull) still require a real DATABASE_URL.
 */
const databaseUrl =
  process.env.DATABASE_URL ?? "postgresql://placeholder:placeholder@127.0.0.1:5432/placeholder";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: databaseUrl,
  },
});
