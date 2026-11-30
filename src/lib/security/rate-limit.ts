import "server-only";
import { createHash } from "node:crypto";
import type Redis from "ioredis";
import { logger } from "@/lib/logger";
import { ensureRedisReady, getRedis } from "@/lib/redis/client";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  /** True when the backing store was unavailable and the check failed open. */
  degraded: boolean;
}

export interface RateLimitStore {
  incr(key: string): Promise<number>;
  pexpire(key: string, milliseconds: number): Promise<number>;
  pttl(key: string): Promise<number>;
}

/**
 * Fixed-window counter. Redis is a defence-in-depth layer in front of the
 * database lockout; if Redis is unavailable we fail open (logging the event)
 * rather than making the whole system impossible to log in to.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  store: RateLimitStore | null = null,
): Promise<RateLimitResult> {
  const windowMs = windowSeconds * 1000;

  try {
    const redis = store ?? getRedis();

    // A plain store (tests) has no connection to wait for.
    if ("status" in redis) await ensureRedisReady(redis as unknown as Redis);

    const count = await redis.incr(key);

    if (count === 1) {
      await redis.pexpire(key, windowMs);
    }

    const ttl = await redis.pttl(key);
    const retryAfterSeconds = ttl > 0 ? Math.ceil(ttl / 1000) : windowSeconds;

    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds,
      degraded: false,
    };
  } catch (error) {
    logger.warn({ err: error, rateLimitKey: key }, "Rate limit store unavailable; failing open");
    return { allowed: true, limit, remaining: limit, retryAfterSeconds: 0, degraded: true };
  }
}

export function hashRateLimitSubject(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

export function loginIpRateLimitKey(ipAddress: string): string {
  return `ratelimit:login:ip:${hashRateLimitSubject(ipAddress || "unknown")}`;
}

export function loginIdentifierRateLimitKey(identifier: string): string {
  return `ratelimit:login:id:${hashRateLimitSubject(identifier.trim().toLowerCase())}`;
}

export function passwordResetRateLimitKey(identifier: string): string {
  return `ratelimit:password-reset:${hashRateLimitSubject(identifier.trim().toLowerCase())}`;
}
