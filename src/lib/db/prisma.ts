import "server-only";
import { PrismaClient } from "@/generated/prisma/client";
import { createPgAdapter } from "@/lib/db/adapter";
import { env } from "@/lib/validation/env";

/**
 * Prisma Client singleton.
 * Prisma ORM 7 requires a driver adapter; we use the pg adapter and keep a
 * single pool across hot reloads in development.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPrismaClient(): PrismaClient {
  return new PrismaClient({ adapter: createPgAdapter(env.DATABASE_URL) });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
