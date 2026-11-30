/**
 * Sends Auth.js messages through the application logger. By default Auth.js
 * prints a stack trace for every wrong password, which buries real faults.
 */
import { logger } from "@/lib/logger";

/** Refusals that are part of normal use; login history already records them. */
const EXPECTED = new Set(["CredentialsSignin", "AccessDenied"]);

type AuthFault = Error & { type?: string; cause?: { err?: unknown } };

export const authLogger = {
  error(error: Error): void {
    const fault = error as AuthFault;
    const authError = fault.type ?? fault.name;

    if (EXPECTED.has(authError)) {
      logger.debug({ authError }, "Sign-in refused");
      return;
    }
    // Only the underlying error: the rest of the cause may carry provider tokens.
    const underlying = fault.cause?.err;
    logger.error(
      { authError, err: underlying instanceof Error ? underlying : fault.message },
      "Authentication error",
    );
  },
  warn(code: string): void {
    logger.warn({ authWarning: code }, "Authentication warning");
  },
  /** Debug payloads include tokens and profiles, so they are never logged. */
  debug: (() => undefined) as (message: string, metadata?: unknown) => void,
};
