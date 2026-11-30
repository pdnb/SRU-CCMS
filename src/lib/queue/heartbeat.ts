import "server-only";
import { logger } from "@/lib/logger";
import { WORKER_HEARTBEAT_KEY } from "@/lib/queue/names";
import { ensureRedisReady, getRedis } from "@/lib/redis/client";

/** When the worker last processed its relay job; `null` when it has not lately. */
export async function readWorkerHeartbeat(): Promise<Date | null> {
  try {
    const redis = getRedis();
    await ensureRedisReady(redis);
    const value = await redis.get(WORKER_HEARTBEAT_KEY);
    return value ? new Date(value) : null;
  } catch (error) {
    logger.warn({ err: error }, "Unable to read the worker heartbeat");
    return null;
  }
}
