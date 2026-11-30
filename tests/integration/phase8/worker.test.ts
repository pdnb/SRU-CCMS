/** The worker with a real Redis, a real SMTP server and the real database. */
import { Queue } from "bullmq";
import Redis from "ioredis";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { getMailConfig } from "@/lib/mail/config";
import { createMailer } from "@/lib/mail/mailer";
import { MAIL_QUEUE } from "@/lib/queue/names";
import { enqueuePasswordResetMail } from "@/lib/queue/producer";
import { notify } from "@/modules/notification/notify";
import { requestPasswordReset } from "@/modules/identity/reset-password-service";
import { readWorkerHeartbeat, startWorkerRuntime } from "@/worker/runtime";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { startSmtpServer } from "../helpers/smtp";

let world: WorkWorld;
let smtp: Awaited<ReturnType<typeof startSmtpServer>>;
let redis: Redis;
let runtime: Awaited<ReturnType<typeof startWorkerRuntime>> | null = null;

beforeAll(async () => {
  await seedIdentityData();
  smtp = await startSmtpServer();
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(smtp.port);
  redis = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
});
beforeEach(async () => {
  await redis.flushdb();
  world = await createWorkWorld();
  smtp.messages.length = 0;
  await prisma.user.update({
    where: { id: world.staff.userId },
    data: { email: "staff@sru.ac.th" },
  });
});
afterEach(async () => {
  await runtime?.close();
  runtime = null;
});
afterAll(async () => {
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_PORT;
  await redis.flushdb();
  redis.disconnect();
  await smtp.close();
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const start = () =>
  startWorkerRuntime({ mailer: createMailer(getMailConfig()!), relayEveryMs: 300 });

async function until(check: () => Promise<boolean> | boolean, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("condition was not met in time");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const announce = () => {
  const entityId = crypto.randomUUID();
  return prisma.$transaction((tx) =>
    notify(tx, {
      type: "TICKET_ASSIGNED",
      recipients: [world.staff.userId],
      actorUserId: null,
      title: "คุณได้รับมอบหมายเรื่องแจ้ง",
      body: "TKT-2569-000001",
      linkPath: `/helpdesk/tickets/${entityId}`,
      entityType: "ticket",
      entityId,
    }),
  );
};

const sent = () => prisma.notificationDelivery.count({ where: { status: "SENT" } });

describe("background worker", { timeout: 30_000 }, () => {
  it("relays the outbox, sends the mail and reports a heartbeat", async () => {
    await announce();
    runtime = await start();

    await until(async () => (await sent()) === 1);

    expect(smtp.messages).toHaveLength(1);
    await until(async () => (await readWorkerHeartbeat()) !== null);
  });

  it("delivers everything queued while no worker was running", async () => {
    await Promise.all([announce(), announce(), announce()]);
    runtime = await start();

    await until(async () => (await sent()) === 3);

    expect(smtp.messages).toHaveLength(3);
  });

  it("still delivers after Redis loses all of its data", async () => {
    runtime = await start();
    await runtime.close();
    await announce();
    await redis.flushdb();

    runtime = await start();

    await until(async () => (await sent()) === 1);
    expect(smtp.messages).toHaveLength(1);
  });

  it("does not send twice with two workers", async () => {
    await Promise.all(Array.from({ length: 10 }, announce));
    runtime = await start();
    const second = await start();
    try {
      await until(async () => (await sent()) === 10);
      await new Promise((resolve) => setTimeout(resolve, 800));
      expect(smtp.messages).toHaveLength(10);
    } finally {
      await second.close();
    }
  });

  it("keeps sending mail while a long reminder scan is still running", async () => {
    let release: () => void = () => undefined;
    const stuck = new Promise<number>((resolve) => {
      release = () => resolve(0);
    });
    let scanning = false;
    await announce();

    runtime = await startWorkerRuntime({
      mailer: createMailer(getMailConfig()!),
      relayEveryMs: 300,
      // Stands in for a scan over a very large register.
      scan: () => {
        scanning = true;
        return stuck;
      },
    });

    try {
      await until(() => scanning);
      await announce();
      await until(async () => (await sent()) === 2, 10_000);
    } finally {
      release();
    }
  }, 30_000);

  it("retries after the mail server refuses", async () => {
    smtp.rejectNext(1);
    await announce();
    runtime = await start();

    await until(
      async () =>
        (await prisma.notificationDelivery.count({ where: { attempts: 1, status: "PENDING" } })) ===
        1,
    );
    // Bring the backoff forward instead of waiting a real minute.
    await prisma.notificationDelivery.updateMany({ data: { nextAttemptAt: new Date() } });

    await until(async () => (await sent()) === 1);
    expect(smtp.messages).toHaveLength(1);
  });
});

describe("password reset by email", () => {
  it("keeps the token unreadable in Redis and mails a working link", async () => {
    const url = "http://localhost:3000/reset-password?token=raw-secret-token-123";
    await enqueuePasswordResetMail({
      to: "staff@sru.ac.th",
      url,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    const queue = new Queue(MAIL_QUEUE, { connection: redis });
    const [job] = await queue.getJobs(["waiting"]);
    expect(JSON.stringify(job!.data)).not.toContain("raw-secret-token-123");
    expect(JSON.stringify(job!.data)).not.toContain("staff@sru.ac.th");
    await queue.close();

    runtime = await start();

    await until(() => smtp.messages.length === 1);
    expect(smtp.messages[0]!.text).toContain(url);
    await until(async () => (await redis.keys("*raw-secret*")).length === 0);
  });

  it("queues mail for a real account and answers the same for an unknown one", async () => {
    const meta = { ipAddress: "127.0.0.9", userAgent: "vitest" };
    const known = await requestPasswordReset("staff@sru.ac.th", meta);
    const unknown = await requestPasswordReset("nobody@sru.ac.th", meta);

    expect(unknown).toEqual({ requested: true });
    expect(known.requested).toBe(true);
    runtime = await start();
    await until(() => smtp.messages.length === 1);
    const token = /token=([A-Za-z0-9_-]+)/.exec(smtp.messages[0]!.text)?.[1];
    expect(token).toBeTruthy();
    const stored = await prisma.passwordResetToken.findFirstOrThrow({ where: { usedAt: null } });
    expect(stored.tokenHash).not.toBe(token);
  });
});
