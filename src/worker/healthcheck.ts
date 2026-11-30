/** Container healthcheck: exits 0 while the worker keeps processing its relay job. */
import "dotenv/config";
import Redis from "ioredis";
import { WORKER_HEARTBEAT_KEY } from "@/lib/queue/names";

async function main(): Promise<void> {
  const redis = new Redis(process.env.REDIS_URL ?? "", {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: () => null,
  });
  redis.on("error", () => undefined);

  const beat = await redis.get(WORKER_HEARTBEAT_KEY);
  redis.disconnect();
  process.exit(beat ? 0 : 1);
}

main().catch(() => process.exit(1));
