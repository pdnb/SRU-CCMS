import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth/config";
import { authLogger } from "@/lib/auth/logger";

/**
 * Auth.js v5 instance (App Router).
 * - JWT session strategy (Credentials provider requirement).
 * - Users and OAuth accounts are persisted in the system's own tables; no
 *   Prisma adapter is used (see docs/architecture/adr/0003-auth-strategy-phase2.md).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  logger: authLogger,
});
