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

export function createRedisClient(url: string): Redis {
  const client = new Redis(url, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2000),
  });

  client.on("error", (error: unknown) => {
    logger.warn({ err: error }, "Redis client error");
  });

  return client;
}

const READY_TIMEOUT_MS = 2500;

/**
 * Resolves once the client can take commands. The offline queue is off, so a
 * command sent while another caller is still connecting would be rejected.
 */
export async function ensureRedisReady(client: Redis, timeoutMs = READY_TIMEOUT_MS): Promise<void> {
  if (client.status === "ready") return;

  await new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      client.off("ready", onReady);
      client.off("end", onEnd);
      if (error) reject(error);
      else resolve();
    };
    const onReady = () => finish();
    const onEnd = () => finish(new Error("Redis connection ended before it was ready"));
    const timer = setTimeout(() => finish(new Error("Timed out waiting for Redis")), timeoutMs);

    client.once("ready", onReady);
    client.once("end", onEnd);

    if (client.status === "wait" || client.status === "end") {
      // A failure is reported through the events above or the timeout.
      client.connect().catch(() => undefined);
    }
  });
}

export function getRedis(): Redis {
  globalForRedis.redis ??= createRedisClient(env.REDIS_URL);
  return globalForRedis.redis;
}

export async function closeRedis(): Promise<void> {
  if (globalForRedis.redis) {
    await globalForRedis.redis.quit();
    globalForRedis.redis = undefined;
  }
}
