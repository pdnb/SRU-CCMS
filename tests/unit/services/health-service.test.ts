import { describe, expect, it } from "vitest";
import { getHealthReport, type HealthProbes } from "@/services/health/health-service";

const healthyProbes: HealthProbes = {
  database: async () => {},
  redis: async () => {},
};

describe("getHealthReport", () => {
  it("reports ok when every dependency responds", async () => {
    const report = await getHealthReport(healthyProbes);

    expect(report.status).toBe("ok");
    expect(report.checks.database.status).toBe("ok");
    expect(report.checks.redis.status).toBe("ok");
    expect(report.meta.timezone).toBe("Asia/Bangkok");
    expect(report.meta.version).toBe("0.5.0");
    expect(Number.isNaN(Date.parse(report.meta.timestamp))).toBe(false);
  });

  it("reports degraded when one dependency fails", async () => {
    const report = await getHealthReport({
      database: async () => {},
      redis: async () => {
        throw new Error("redis down");
      },
    });

    expect(report.status).toBe("degraded");
    expect(report.checks.database.status).toBe("ok");
    expect(report.checks.redis.status).toBe("fail");
  });

  it("never leaks internal error details in the response payload", async () => {
    const report = await getHealthReport({
      database: async () => {
        throw new Error("postgresql://admin:super-secret@db:5432/prod");
      },
      redis: async () => {},
    });

    const serialized = JSON.stringify(report);

    expect(report.status).toBe("degraded");
    expect(serialized).not.toContain("super-secret");
    expect(serialized).not.toContain("postgresql://");
  });

  it("records a latency value for every probe", async () => {
    const report = await getHealthReport(healthyProbes);

    expect(report.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(report.checks.redis.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
