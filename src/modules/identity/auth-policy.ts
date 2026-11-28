/**
 * Authentication policy constants and pure helpers.
 * Keeping these decisions in a dependency-free module makes the rules testable
 * and prevents the UI, proxy and services from inventing their own thresholds.
 */

export const AUTH_POLICY = {
  maxFailedLoginAttempts: 5,
  lockoutMinutes: 15,
  sessionMaxAgeSeconds: 8 * 60 * 60,
  sessionUpdateAgeSeconds: 15 * 60,
  passwordResetTokenMinutes: 60,
  loginRateLimit: {
    perIp: { limit: 30, windowSeconds: 15 * 60 },
    perIdentifier: { limit: 10, windowSeconds: 15 * 60 },
  },
} as const;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/** Username or email, normalised to the form stored in the database. */
export function normalizeIdentifier(value: string): string {
  const trimmed = value.trim();
  return trimmed.includes("@") ? normalizeEmail(trimmed) : normalizeUsername(trimmed);
}

export function parseCommaSeparated(value: string | undefined | null): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
}

/**
 * A Google email is allowed when it appears in the explicit allowlist or its
 * domain exactly matches an allowed domain (including subdomains), unless it is
 * explicitly denied. Deny always wins.
 */
export function isEmailAllowed(
  email: string,
  options: {
    allowedDomains: readonly string[];
    allowedEmails?: readonly string[];
    deniedEmails?: readonly string[];
  },
): boolean {
  const normalized = normalizeEmail(email);

  if (options.deniedEmails?.includes(normalized)) {
    return false;
  }

  if (options.allowedEmails?.includes(normalized)) {
    return true;
  }

  const domain = normalized.split("@")[1];

  if (!domain) {
    return false;
  }

  return options.allowedDomains.some(
    (allowed) => domain === allowed || domain.endsWith(`.${allowed}`),
  );
}

export interface FailedLoginState {
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}

/**
 * Applies one failed credential attempt. The account locks for 15 minutes once
 * the configured threshold is reached; further failures extend the lock from
 * the time of the latest attempt.
 */
export function applyFailedLoginAttempt(
  current: Pick<FailedLoginState, "failedLoginAttempts">,
  now: Date = new Date(),
): FailedLoginState {
  const failedLoginAttempts = current.failedLoginAttempts + 1;
  const shouldLock = failedLoginAttempts >= AUTH_POLICY.maxFailedLoginAttempts;
  const lockedUntil = shouldLock
    ? new Date(now.getTime() + AUTH_POLICY.lockoutMinutes * 60_000)
    : null;

  return { failedLoginAttempts, lockedUntil };
}

export function isLockActive(lockedUntil: Date | null, now: Date = new Date()): boolean {
  return lockedUntil !== null && lockedUntil.getTime() > now.getTime();
}

export function remainingLockSeconds(lockedUntil: Date | null, now: Date = new Date()): number {
  if (!isLockActive(lockedUntil, now)) {
    return 0;
  }

  return Math.ceil(((lockedUntil as Date).getTime() - now.getTime()) / 1000);
}

/**
 * Only same-origin, relative callback URLs are accepted. Protocol-relative
 * (`//evil.example`) and absolute URLs are rejected to prevent open redirects.
 */
export function safeCallbackUrl(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string" || value.length === 0) {
    return fallback;
  }

  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }

  if (/[\u0000-\u001f\u007f]/.test(value)) {
    return fallback;
  }

  return value;
}
