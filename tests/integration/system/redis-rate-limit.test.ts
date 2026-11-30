import type Redis from "ioredis";
import { afterEach, describe, expect, it } from "vitest";
import { createRedisClient } from "@/lib/redis/client";
import { consumeRateLimit } from "@/lib/security/rate-limit";

const clients: Redis[] = [];
const freshClient = () => {
  const client = createRedisClient(process.env.REDIS_URL!);
  clients.push(client);
  return client;
};

afterEach(async () => {
  await Promise.all(clients.map((client) => client.quit().catch(() => undefined)));
  clients.length = 0;
});

/** Known issue 17: the first logins after a start must still be counted. */
describe("rate limit against a real Redis client that is still connecting", () => {
  it("counts simultaneous first requests instead of failing open", async () => {
    const store = freshClient();
    const key = `test:first:${crypto.randomUUID()}`;

    const results = await Promise.all([1, 2, 3, 4].map(() => consumeRateLimit(key, 2, 60, store)));

    expect(results.map((result) => result.degraded)).toEqual([false, false, false, false]);
    expect(results.filter((result) => result.allowed)).toHaveLength(2);
  });

  it("waits for a connection that something else already started", async () => {
    const store = freshClient();
    const connecting = store.connect();

    const result = await consumeRateLimit(`test:other:${crypto.randomUUID()}`, 5, 60, store);

    await connecting;
    expect(result.degraded).toBe(false);
  });

  it("still fails open, quickly, when Redis cannot be reached", async () => {
    const store = createRedisClient("redis://127.0.0.1:1");
    clients.push(store);
    const started = Date.now();

    const result = await consumeRateLimit("test:down", 5, 60, store);

    expect(result).toMatchObject({ allowed: true, degraded: true });
    expect(Date.now() - started).toBeLessThan(5000);
    store.disconnect();
  });
});
