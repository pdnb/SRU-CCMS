import "server-only";
import pino from "pino";
import { env } from "@/lib/validation/env";

/**
 * Structured JSON logger with redaction for authentication and secret material.
 * Logs are emitted as JSON so they can be shipped to a log collector.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  base: { app: "sru-ccms", env: env.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "password",
      "*.password",
      "passwordHash",
      "*.passwordHash",
      "token",
      "*.token",
      "accessToken",
      "*.accessToken",
      "refreshToken",
      "*.refreshToken",
      "authorization",
      "*.authorization",
      "cookie",
      "*.cookie",
      "secret",
      "*.secret",
      "req.headers.authorization",
      "req.headers.cookie",
      "err.config.headers.authorization",
    ],
    censor: "[REDACTED]",
  },
});
