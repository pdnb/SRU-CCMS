import "server-only";
import Redis from "ioredis";
import { logger } from "@/lib/logger";
import { env } from "@/lib/validation/env";

/**
 * Redis client singleton.
 * Connections are lazy so that a Redis outage cannot prevent the application
 * shell from rendering; health checks report degraded state instead.
 */
const globalForRedis = globalThis as unknown as { redis?: Redis };

export function getRedis(): Redis {
  if (!globalForRedis.redis) {
    const client = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      retryStrategy: (attempt) => Math.min(attempt * 200, 2000),
    });

    client.on("error", (error: unknown) => {
      logger.warn({ err: error }, "Redis client error");
    });

    globalForRedis.redis = client;
  }

  return globalForRedis.redis;
}

export async function closeRedis(): Promise<void> {
  if (globalForRedis.redis) {
    await globalForRedis.redis.quit();
    globalForRedis.redis = undefined;
  }
}
