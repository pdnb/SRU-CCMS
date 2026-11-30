/**
 * Background processing (ADR-0010 §3). Everything a job does is idempotent or
 * guarded in PostgreSQL, so a job may run again after a crash.
 */
import "server-only";
import { Queue, Worker, type Job } from "bullmq";
import Redis from "ioredis";
import { logger } from "@/lib/logger";
import type { Mailer } from "@/lib/mail/mailer";
import {
  HEARTBEAT_TTL_SECONDS,
  JOBS,
  MAIL_QUEUE,
  RELAY_QUEUE,
  SCHEDULE_QUEUE,
  WORKER_HEARTBEAT_KEY,
} from "@/lib/queue/names";
import type { PasswordResetMail } from "@/lib/queue/producer";
import { unseal } from "@/lib/security/seal";
import { env } from "@/lib/validation/env";
import { purgeOldNotifications } from "@/modules/notification/cleanup";
import {
  listDueDeliveries,
  releaseStaleDeliveries,
  sendDelivery,
} from "@/modules/notification/delivery-service";
import { scanReminders } from "@/modules/notification/reminders";

export { readWorkerHeartbeat } from "@/lib/queue/heartbeat";

const MINUTE_MS = 60_000;

export interface WorkerOptions {
  /** `null` when SMTP is not configured: reminders still run. */
  mailer: Mailer | null;
  relayEveryMs?: number;
  scan?: () => Promise<unknown>;
}

function resetMessage(mail: PasswordResetMail) {
  return {
    to: mail.to,
    subject: "[SRU-CCMS] ตั้งรหัสผ่านใหม่",
    text: [
      "มีคำขอตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ",
      "",
      mail.url,
      "",
      "ลิงก์ใช้ได้ครั้งเดียวและมีอายุจำกัด หากคุณไม่ได้เป็นผู้ขอ ไม่ต้องดำเนินการใด ๆ",
    ].join("\n"),
  };
}

export async function startWorkerRuntime({
  mailer,
  relayEveryMs = 15_000,
  scan = () => scanReminders(),
}: WorkerOptions) {
  // BullMQ workers block on Redis, which requires unlimited command retries.
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  connection.on("error", (error) => logger.warn({ err: error }, "Worker Redis error"));

  const mailQueue = new Queue(MAIL_QUEUE, { connection });
  const scheduleQueue = new Queue(SCHEDULE_QUEUE, { connection });
  const relayQueue = new Queue(RELAY_QUEUE, { connection });

  async function relay(): Promise<void> {
    await releaseStaleDeliveries();

    if (mailer) {
      const due = await listDueDeliveries();
      if (due.length > 0) {
        await mailQueue.addBulk(
          due.map((row) => ({
            name: JOBS.deliver,
            data: { deliveryId: row.id },
            // The same pending attempt is queued once, however often it is relayed.
            opts: {
              jobId: `delivery-${row.id}-${row.attempts}`,
              removeOnComplete: true,
              removeOnFail: true,
            },
          })),
        );
      }
    }

    await connection.set(
      WORKER_HEARTBEAT_KEY,
      new Date().toISOString(),
      "EX",
      HEARTBEAT_TTL_SECONDS,
    );
  }

  async function handleMail(job: Job): Promise<void> {
    if (!mailer) throw new Error("SMTP is not configured on this worker");

    if (job.name === JOBS.deliver) {
      await sendDelivery((job.data as { deliveryId: string }).deliveryId, mailer);
      return;
    }
    if (job.name === JOBS.passwordReset) {
      const mail = unseal((job.data as { sealed: string }).sealed) as PasswordResetMail;
      if (new Date(mail.expiresAt).getTime() > Date.now()) await mailer.send(resetMessage(mail));
      return;
    }
    throw new Error(`Unknown mail job ${job.name}`);
  }

  async function handleSchedule(job: Job): Promise<void> {
    if (job.name === JOBS.reminders) await scan();
    else if (job.name === JOBS.cleanup) {
      const removed = await purgeOldNotifications();
      if (removed > 0) logger.info({ removed }, "Old notifications removed");
    } else throw new Error(`Unknown scheduled job ${job.name}`);
  }

  const workers = [
    new Worker(MAIL_QUEUE, handleMail, { connection, concurrency: 5 }),
    new Worker(SCHEDULE_QUEUE, handleSchedule, { connection, concurrency: 1 }),
    new Worker(RELAY_QUEUE, relay, { connection, concurrency: 1 }),
  ];

  for (const worker of workers) {
    worker.on("failed", (job, error) =>
      logger.error(
        { err: error, queue: worker.name, job: job?.name, attempts: job?.attemptsMade },
        "Background job failed",
      ),
    );
    worker.on("error", (error) => logger.warn({ err: error, queue: worker.name }, "Worker error"));
  }

  // Upserting is idempotent: restarts and extra workers add no duplicate schedules.
  const schedule = (queue: Queue, name: string, every: number) =>
    queue.upsertJobScheduler(
      name,
      { every },
      { name, opts: { removeOnComplete: true, removeOnFail: 50 } },
    );
  await schedule(relayQueue, JOBS.relay, relayEveryMs);
  await schedule(scheduleQueue, JOBS.reminders, 15 * MINUTE_MS);
  await schedule(scheduleQueue, JOBS.cleanup, 24 * 60 * MINUTE_MS);

  await Promise.all(workers.map((worker) => worker.waitUntilReady()));
  logger.info({ email: mailer !== null }, "Worker started");

  return {
    /** Lets running jobs finish before disconnecting. */
    async close(): Promise<void> {
      await Promise.all(workers.map((worker) => worker.close()));
      await Promise.all([mailQueue.close(), scheduleQueue.close(), relayQueue.close()]);
      await connection.quit();
      mailer?.close();
    },
  };
}
