import { describe, expect, it } from "vitest";
import { consumeRateLimit, type RateLimitStore } from "@/lib/security/rate-limit";

function fakeStore(): RateLimitStore & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  const ttls = new Map<string, number>();

  return {
    counts,
    async incr(key) {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
    async pexpire(key, ms) {
      ttls.set(key, ms);
      return 1;
    },
    async pttl(key) {
      return ttls.get(key) ?? -1;
    },
  };
}

describe("consumeRateLimit", () => {
  it("allows requests up to the limit and blocks beyond it", async () => {
    const store = fakeStore();

    for (let i = 0; i < 3; i += 1) {
      await expect(consumeRateLimit("k", 3, 60, store)).resolves.toMatchObject({ allowed: true });
    }

    await expect(consumeRateLimit("k", 3, 60, store)).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
    });
  });

  it("expires the window on the first increment", async () => {
    const store = fakeStore();

    await expect(consumeRateLimit("k", 5, 60, store)).resolves.toMatchObject({
      allowed: true,
      remaining: 4,
    });
    await expect(consumeRateLimit("k", 5, 60, store)).resolves.toMatchObject({
      allowed: true,
      remaining: 3,
    });
  });

  it("returns a positive retry-after for a blocked key", async () => {
    const store = fakeStore();
    await consumeRateLimit("k", 1, 60, store);
    const result = await consumeRateLimit("k", 1, 60, store);

    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
  });
});
