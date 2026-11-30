/**
 * Operational status for monitoring (ADR-0011 §9): dependencies, the worker,
 * the mail outbox and the backups, reduced to a list of alerts.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { appConfig } from "@/config/app";
import { prisma } from "@/lib/db/prisma";
import { getMailConfig } from "@/lib/mail/config";
import { readWorkerHeartbeat } from "@/lib/queue/heartbeat";
import { getStorage } from "@/lib/storage";
import { defaultProbes, runProbe, type ProbeCheck } from "@/services/health/health-service";

const HOUR_MS = 3_600_000;
const DEFAULT_BACKUP_MAX_AGE_HOURS = 26;
const RESTORE_CHECK_MAX_AGE_MS = 8 * 24 * HOUR_MS;
const MAIL_OVERDUE_MS = 15 * 60_000;
const STORAGE_TIMEOUT_MS = 5000;

export type AlertLevel = "warning" | "critical";

export interface Alert {
  code: string;
  level: AlertLevel;
  message: string;
}

export interface OpsProbes {
  database: () => Promise<void>;
  redis: () => Promise<void>;
  storage: () => Promise<void>;
}

export interface OpsOptions {
  now?: Date;
  probes?: OpsProbes;
  heartbeat?: () => Promise<Date | null>;
  emailConfigured?: boolean;
  backupMaxAgeHours?: number;
}

export interface OpsStatus {
  status: "ok" | AlertLevel;
  alerts: Alert[];
  checks: {
    database: ProbeCheck;
    redis: ProbeCheck;
    storage: ProbeCheck;
    worker: { status: "ok" | "fail" | "unknown"; lastSeenAt: string | null };
  };
  /** `null` while the database cannot be read. */
  mail: { failed: number; overdue: number } | null;
  backup: {
    lastSuccessAt: string | null;
    offsite: boolean;
    lastRestoreCheckAt: string | null;
  } | null;
  meta: { version: string; timestamp: string };
}

/** Writes, reads back and removes a small object, as an upload would. */
async function probeStorage(): Promise<void> {
  const storage = getStorage();
  const key = `health/probe-${randomUUID()}.txt`;
  const body = new TextEncoder().encode(key);

  await storage.put(key, body, "text/plain");
  try {
    const read = await storage.get(key);
    if (Buffer.compare(Buffer.from(read), Buffer.from(body)) !== 0) {
      throw new Error("Storage returned different content");
    }
  } finally {
    await storage.remove(key);
  }
}

// Written by the backup service (docker/backup/lib.sh).
const successSchema = z.object({ at: z.iso.datetime(), name: z.string(), offsite: z.boolean() });
const failureSchema = z.object({ at: z.iso.datetime() });
const restoreSchema = z.object({ at: z.iso.datetime(), name: z.string(), ok: z.boolean() });

async function readBackupRecords() {
  const rows = await prisma.systemSetting.findMany({
    where: {
      key: { in: ["ops.backup.last_success", "ops.backup.last_failure", "ops.restore_check.last"] },
    },
    select: { key: true, value: true },
  });
  const read = <T>(key: string, schema: z.ZodType<T>): T | null => {
    const parsed = schema.safeParse(rows.find((row) => row.key === key)?.value);
    return parsed.success ? parsed.data : null;
  };

  return {
    success: read("ops.backup.last_success", successSchema),
    failure: read("ops.backup.last_failure", failureSchema),
    restore: read("ops.restore_check.last", restoreSchema),
  };
}

async function readMailQueue(now: Date, emailConfigured: boolean) {
  const [failed, overdue] = await Promise.all([
    prisma.notificationDelivery.count({ where: { status: "FAILED" } }),
    emailConfigured
      ? prisma.notificationDelivery.count({
          where: {
            status: "PENDING",
            nextAttemptAt: { lt: new Date(now.getTime() - MAIL_OVERDUE_MS) },
          },
        })
      : 0,
  ]);
  return { failed, overdue };
}

function configuredMaxAge(): number {
  const hours = Number(process.env.BACKUP_MAX_AGE_HOURS);
  return Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_BACKUP_MAX_AGE_HOURS;
}

export async function getOpsStatus(options: OpsOptions = {}): Promise<OpsStatus> {
  const now = options.now ?? new Date();
  const probes = options.probes ?? { ...defaultProbes, storage: probeStorage };
  const emailConfigured = options.emailConfigured ?? getMailConfig() !== null;
  const maxAgeMs = (options.backupMaxAgeHours ?? configuredMaxAge()) * HOUR_MS;

  const [database, redis, storage] = await Promise.all([
    runProbe("database", probes.database),
    runProbe("redis", probes.redis),
    runProbe("storage", probes.storage, STORAGE_TIMEOUT_MS),
  ]);

  const alerts: Alert[] = [];
  const raise = (level: AlertLevel, code: string, message: string) =>
    alerts.push({ level, code, message });

  if (database.status === "fail") raise("critical", "DATABASE_DOWN", "PostgreSQL does not answer.");
  if (redis.status === "fail") raise("critical", "REDIS_DOWN", "Redis does not answer.");
  if (storage.status === "fail") {
    raise("critical", "STORAGE_DOWN", "Attachment storage cannot write and read a file.");
  }

  // The heartbeat lives in Redis, so it says nothing while Redis is down.
  let worker: OpsStatus["checks"]["worker"] = { status: "unknown", lastSeenAt: null };
  if (redis.status === "ok") {
    const seen = await (options.heartbeat ?? readWorkerHeartbeat)();
    worker = { status: seen ? "ok" : "fail", lastSeenAt: seen?.toISOString() ?? null };
    if (!seen) {
      raise("critical", "WORKER_DOWN", "The background worker has not reported recently.");
    }
  }

  let mail: OpsStatus["mail"] = null;
  let backup: OpsStatus["backup"] = null;

  if (database.status === "ok") {
    mail = await readMailQueue(now, emailConfigured);
    if (mail.failed > 0) {
      raise(
        "warning",
        "EMAIL_FAILED",
        `${mail.failed} email(s) were given up; see system settings.`,
      );
    }
    if (mail.overdue > 0) {
      raise("warning", "EMAIL_BACKLOG", `${mail.overdue} email(s) have waited over 15 minutes.`);
    }

    const { success, failure, restore } = await readBackupRecords();
    const age = (at: string) => now.getTime() - Date.parse(at);
    backup = {
      lastSuccessAt: success?.at ?? null,
      offsite: success?.offsite ?? false,
      lastRestoreCheckAt: restore?.at ?? null,
    };

    if (!success) {
      raise("critical", "BACKUP_MISSING", "No successful backup is recorded.");
    } else {
      if (age(success.at) > maxAgeMs) {
        raise("critical", "BACKUP_STALE", "The last successful backup is too old.");
      }
      if (!success.offsite) {
        raise("warning", "BACKUP_NOT_OFFSITE", "The last backup exists only on this server.");
      }
    }
    if (failure && (!success || Date.parse(failure.at) >= Date.parse(success.at))) {
      raise("warning", "BACKUP_FAILED", "The latest backup attempt did not complete.");
    }
    if (restore && !restore.ok) {
      raise("critical", "RESTORE_CHECK_FAILED", "The last restore check failed.");
    } else if (!restore || age(restore.at) > RESTORE_CHECK_MAX_AGE_MS) {
      raise("warning", "RESTORE_CHECK_STALE", "No restore has been proven in the last 8 days.");
    }
  }

  const status = alerts.some((alert) => alert.level === "critical")
    ? "critical"
    : alerts.length > 0
      ? "warning"
      : "ok";

  return {
    status,
    alerts,
    checks: { database, redis, storage, worker },
    mail,
    backup,
    meta: { version: appConfig.version, timestamp: now.toISOString() },
  };
}
