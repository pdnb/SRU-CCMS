import "server-only";
import { performance } from "node:perf_hooks";
import { appConfig } from "@/config/app";
import { prisma } from "@/lib/db/prisma";
import { logger } from "@/lib/logger";
import { ensureRedisReady, getRedis } from "@/lib/redis/client";

export type ProbeStatus = "ok" | "fail";
export type OverallStatus = "ok" | "degraded";

export interface ProbeCheck {
  status: ProbeStatus;
  latencyMs: number;
}

export interface HealthChecks {
  database: ProbeCheck;
  redis: ProbeCheck;
}

export interface HealthReport {
  status: OverallStatus;
  checks: HealthChecks;
  meta: {
    version: string;
    timezone: string;
    timestamp: string;
  };
}

export interface HealthProbes {
  database: () => Promise<void>;
  redis: () => Promise<void>;
}

const PROBE_TIMEOUT_MS = 2500;

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error("Health probe timed out"));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

/** Runs one dependency check with a time limit. */
export async function runProbe(
  name: string,
  probe: () => Promise<void>,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<ProbeCheck> {
  const start = performance.now();

  try {
    await withTimeout(probe(), timeoutMs);
    return { status: "ok", latencyMs: Math.round(performance.now() - start) };
  } catch (error) {
    // Details stay in server logs; the API response never exposes error text.
    logger.warn({ err: error, probe: name }, "Health probe failed");
    return { status: "fail", latencyMs: Math.round(performance.now() - start) };
  }
}

export const defaultProbes: HealthProbes = {
  database: async () => {
    await prisma.$queryRaw`SELECT 1`;
  },
  redis: async () => {
    const redis = getRedis();

    await ensureRedisReady(redis);

    const response = await redis.ping();

    if (response !== "PONG") {
      throw new Error("Unexpected Redis PING response");
    }
  },
};

export async function getHealthReport(probes: HealthProbes = defaultProbes): Promise<HealthReport> {
  const [database, redis] = await Promise.all([
    runProbe("database", probes.database),
    runProbe("redis", probes.redis),
  ]);

  return {
    status: database.status === "ok" && redis.status === "ok" ? "ok" : "degraded",
    checks: { database, redis },
    meta: {
      version: appConfig.version,
      timezone: appConfig.timeZone,
      timestamp: new Date().toISOString(),
    },
  };
}
