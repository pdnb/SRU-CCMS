/**
 * Monitoring: one endpoint an uptime monitor can poll for the state of the
 * database, Redis, storage, the worker, the mail queue and the backups.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { WORKER_HEARTBEAT_KEY } from "@/lib/queue/names";
import { ensureRedisReady, getRedis } from "@/lib/redis/client";
import { getOpsStatus, type OpsOptions } from "@/modules/ops/status-service";
import { GET } from "@/app/api/ops/status/route";
import { clearUsers } from "../helpers/seed";

const NOW = new Date("2026-11-30T05:00:00.000Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const TOKEN = "monitor-Qm7xZp2Lr9Tv4Wc8Ny3Bk6Hd1Fs5Ga0Je";

const healthy: OpsOptions = {
  now: NOW,
  emailConfigured: true,
  probes: { database: async () => {}, redis: async () => {}, storage: async () => {} },
  heartbeat: async () => new Date(NOW.getTime() - 10_000),
};

async function record(key: string, value: object): Promise<void> {
  await prisma.systemSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

const goodBackups = async () => {
  await record("ops.backup.last_success", { at: hoursAgo(4), name: "set-1", offsite: true });
  await record("ops.restore_check.last", { at: hoursAgo(48), name: "set-1", ok: true });
};

async function alerts(options: OpsOptions = healthy) {
  const status = await getOpsStatus(options);
  return {
    status: status.status,
    codes: status.alerts.map((alert) => `${alert.level}:${alert.code}`).sort(),
  };
}

beforeEach(async () => {
  await clearUsers();
  await prisma.notification.deleteMany();
  await prisma.systemSetting.deleteMany({ where: { key: { startsWith: "ops." } } });
});

describe("operational status", () => {
  it("is ok when every part works and backups are recent", async () => {
    await goodBackups();

    const status = await getOpsStatus(healthy);

    expect(status.status).toBe("ok");
    expect(status.alerts).toEqual([]);
    expect(status.backup).toEqual({
      lastSuccessAt: hoursAgo(4),
      offsite: true,
      lastRestoreCheckAt: hoursAgo(48),
    });
  });

  it.each([
    ["database", "DATABASE_DOWN"],
    ["redis", "REDIS_DOWN"],
    ["storage", "STORAGE_DOWN"],
  ] as const)("is critical when %s does not answer", async (probe, code) => {
    await goodBackups();
    const result = await alerts({
      ...healthy,
      probes: {
        ...healthy.probes!,
        [probe]: async () => {
          throw new Error("connect ECONNREFUSED 10.0.0.5 password=private");
        },
      },
    });

    expect(result).toEqual({ status: "critical", codes: [`critical:${code}`] });
  });

  it("does not repeat internal error text", async () => {
    const status = await getOpsStatus({
      ...healthy,
      probes: {
        ...healthy.probes!,
        storage: async () => {
          throw new Error("AccessDenied for key private-key-id");
        },
      },
    });

    expect(JSON.stringify(status)).not.toContain("private-key-id");
  });

  it("is critical when the worker has stopped", async () => {
    await goodBackups();

    expect(await alerts({ ...healthy, heartbeat: async () => null })).toEqual({
      status: "critical",
      codes: ["critical:WORKER_DOWN"],
    });
  });

  it("is critical when there has never been a backup", async () => {
    expect((await alerts()).codes).toContain("critical:BACKUP_MISSING");
  });

  it("is critical when the last good backup is older than 26 hours", async () => {
    await goodBackups();
    await record("ops.backup.last_success", { at: hoursAgo(27), name: "old", offsite: true });

    expect(await alerts()).toEqual({ status: "critical", codes: ["critical:BACKUP_STALE"] });
  });

  it("honours a configured backup age limit", async () => {
    await goodBackups();

    expect((await alerts({ ...healthy, backupMaxAgeHours: 3 })).codes).toEqual([
      "critical:BACKUP_STALE",
    ]);
  });

  it("treats an unreadable backup record as no backup", async () => {
    await goodBackups();
    await record("ops.backup.last_success", { at: "yesterday" });

    expect((await alerts()).codes).toContain("critical:BACKUP_MISSING");
  });

  it("warns when the latest attempt failed after the last success", async () => {
    await goodBackups();
    await record("ops.backup.last_failure", { at: hoursAgo(1), message: "disk full" });

    expect(await alerts()).toEqual({ status: "warning", codes: ["warning:BACKUP_FAILED"] });
  });

  it("forgets a failure that a later backup recovered from", async () => {
    await goodBackups();
    await record("ops.backup.last_failure", { at: hoursAgo(9), message: "disk full" });

    expect((await alerts()).status).toBe("ok");
  });

  it("warns when backups stay on the same machine", async () => {
    await goodBackups();
    await record("ops.backup.last_success", { at: hoursAgo(4), name: "set-1", offsite: false });

    expect((await alerts()).codes).toEqual(["warning:BACKUP_NOT_OFFSITE"]);
  });

  it("is critical when the last restore check failed", async () => {
    await goodBackups();
    await record("ops.restore_check.last", { at: hoursAgo(1), name: "set-1", ok: false });

    expect((await alerts()).codes).toEqual(["critical:RESTORE_CHECK_FAILED"]);
  });

  it("warns when no restore has been proven for over eight days", async () => {
    await goodBackups();
    await record("ops.restore_check.last", { at: hoursAgo(9 * 24), name: "set-0", ok: true });
    expect((await alerts()).codes).toEqual(["warning:RESTORE_CHECK_STALE"]);

    await prisma.systemSetting.delete({ where: { key: "ops.restore_check.last" } });
    expect((await alerts()).codes).toEqual(["warning:RESTORE_CHECK_STALE"]);
  });

  describe("mail queue", () => {
    async function delivery(status: "PENDING" | "FAILED" | "SENT", minutesOld: number) {
      const user = await prisma.user.create({
        data: { username: `ops-${Math.random().toString(36).slice(2)}`, status: "ACTIVE" },
      });
      const at = new Date(NOW.getTime() - minutesOld * 60_000);
      await prisma.notification.create({
        data: {
          userId: user.id,
          type: "TASK_ASSIGNED",
          category: "TASK",
          title: "ทดสอบ",
          body: "ข้อความทดสอบ",
          linkPath: "/notifications",
          entityType: "task",
          entityId: user.id,
          delivery: {
            create: {
              status,
              nextAttemptAt: at,
              attempts: status === "FAILED" ? 5 : status === "SENT" ? 1 : 0,
              sentAt: status === "SENT" ? at : null,
            },
          },
        },
      });
    }

    beforeEach(goodBackups);

    it("warns about messages that gave up", async () => {
      await delivery("FAILED", 60);

      const status = await getOpsStatus(healthy);

      expect(status.mail).toEqual({ failed: 1, overdue: 0 });
      expect(status.alerts.map((alert) => alert.code)).toEqual(["EMAIL_FAILED"]);
    });

    it("warns about messages waiting longer than 15 minutes", async () => {
      await delivery("PENDING", 16);
      await delivery("PENDING", 14);
      await delivery("SENT", 600);

      const status = await getOpsStatus(healthy);

      expect(status.mail).toEqual({ failed: 0, overdue: 1 });
      expect(status.alerts.map((alert) => alert.code)).toEqual(["EMAIL_BACKLOG"]);
    });

    it("does not report a backlog when email is switched off", async () => {
      await delivery("PENDING", 60);

      expect((await alerts({ ...healthy, emailConfigured: false })).status).toBe("ok");
    });
  });
});

describe("GET /api/ops/status", () => {
  const call = (authorization?: string) =>
    GET(
      new Request("http://localhost:3000/api/ops/status", {
        headers: authorization ? { authorization } : {},
      }),
    );

  function withToken<T>(value: string | undefined, action: () => Promise<T>): Promise<T> {
    const before = process.env.MONITORING_TOKEN;
    if (value === undefined) delete process.env.MONITORING_TOKEN;
    else process.env.MONITORING_TOKEN = value;
    return action().finally(() => {
      if (before === undefined) delete process.env.MONITORING_TOKEN;
      else process.env.MONITORING_TOKEN = before;
    });
  }

  it("does not exist until a monitoring token is configured", async () => {
    await withToken(undefined, async () => {
      expect((await call(`Bearer ${TOKEN}`)).status).toBe(404);
    });
    await withToken("too-short", async () => {
      expect((await call("Bearer too-short")).status).toBe(404);
    });
  });

  it.each([
    ["no credentials", undefined],
    ["a wrong token", "Bearer wrong-token-wrong-token-wrong-token-00"],
    ["a prefix of the token", `Bearer ${TOKEN.slice(0, -1)}`],
    ["another scheme", `Basic ${TOKEN}`],
  ])("refuses %s without revealing anything", async (_name, authorization) => {
    await withToken(TOKEN, async () => {
      const response = await call(authorization);

      expect(response.status).toBe(401);
      expect(Object.keys((await response.json()) as object)).toEqual(["error"]);
    });
  });

  it("answers 503 while there is a critical alert, and 200 otherwise", async () => {
    await withToken(TOKEN, async () => {
      const redis = getRedis();
      await ensureRedisReady(redis);
      await redis.set(WORKER_HEARTBEAT_KEY, new Date().toISOString(), "EX", 60);

      const missing = await call(`Bearer ${TOKEN}`);
      expect(missing.status).toBe(503);
      expect(missing.headers.get("cache-control")).toContain("no-store");

      const now = new Date().toISOString();
      await record("ops.backup.last_success", { at: now, name: "s", offsite: true });
      await record("ops.restore_check.last", { at: now, name: "s", ok: true });

      const ready = await call(`Bearer ${TOKEN}`);
      expect(ready.status).toBe(200);
      const body = (await ready.json()) as { status: string; checks: Record<string, unknown> };
      expect(body.status).toBe("ok");
      // The real probes ran against the test database, Redis and local storage.
      expect(Object.keys(body.checks).sort()).toEqual(["database", "redis", "storage", "worker"]);

      await redis.del(WORKER_HEARTBEAT_KEY);
    });
  });
});
