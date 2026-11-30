/** The email outbox: at-least-once, retried, never silently lost (ADR-0010 §2). */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { getMailConfig } from "@/lib/mail/config";
import { createMailer, type Mailer } from "@/lib/mail/mailer";
import {
  getDeliveryOverview,
  listDueDeliveryIds,
  MAX_DELIVERY_ATTEMPTS,
  releaseStaleDeliveries,
  retryFailedDelivery,
  sendDelivery,
} from "@/modules/notification/delivery-service";
import { notify } from "@/modules/notification/notify";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  saveEmailPreferences,
  saveNotificationSettings,
} from "@/modules/notification/settings-service";
import { seedIdentityData } from "../helpers/seed";
import { as } from "../helpers/phase6";
import { createWorkWorld, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { startSmtpServer } from "../helpers/smtp";

let world: WorkWorld;
let smtp: Awaited<ReturnType<typeof startSmtpServer>>;
let mailer: Mailer;

beforeAll(async () => {
  await seedIdentityData();
  smtp = await startSmtpServer();
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(smtp.port);
  mailer = createMailer(getMailConfig()!);
});
beforeEach(async () => {
  world = await createWorkWorld();
  smtp.messages.length = 0;
  smtp.rejectNext(0);
  await prisma.user.update({
    where: { id: world.staff.userId },
    data: { email: "staff@sru.ac.th" },
  });
});
afterAll(async () => {
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_PORT;
  mailer.close();
  await smtp.close();
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const NOW = new Date("2026-03-15T05:00:00.000Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

async function announce(userId = world.staff.userId): Promise<string | null> {
  const entityId = crypto.randomUUID();
  await prisma.$transaction((tx) =>
    notify(
      tx,
      {
        type: "TASK_ASSIGNED",
        recipients: [userId],
        actorUserId: null,
        title: "คุณได้รับมอบหมายงาน",
        body: "TSK-2569-000001 ตรวจสอบสวิตช์",
        linkPath: `/work/tasks/${entityId}`,
        entityType: "task",
        entityId,
      },
      NOW,
    ),
  );
  const row = await prisma.notificationDelivery.findFirst({
    where: { notification: { entityId } },
  });
  return row?.id ?? null;
}

const row = (id: string) => prisma.notificationDelivery.findUniqueOrThrow({ where: { id } });

describe("who gets email", () => {
  it("queues a delivery only when mail, settings, preference and address allow", async () => {
    await expect(announce()).resolves.toEqual(expect.any(String));
    await expect(announce(world.colleague.userId)).resolves.toBeNull(); // no address

    await saveEmailPreferences(world.staff.userId, {
      TASK: false,
      TICKET: true,
      WORKLOAD: true,
      MAINTENANCE: true,
    });
    await expect(announce()).resolves.toBeNull();
    await expect(prisma.notification.count()).resolves.toBe(3); // in-app is never switched off
  });

  it("obeys the organisation's switches", async () => {
    const [actor, context] = await as(world.admin);
    await saveNotificationSettings(
      {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        categories: { ...DEFAULT_NOTIFICATION_SETTINGS.categories, TASK: false },
      },
      actor,
      context,
    );
    await expect(announce()).resolves.toBeNull();

    await saveNotificationSettings(
      { ...DEFAULT_NOTIFICATION_SETTINGS, emailEnabled: false },
      actor,
      context,
    );
    await expect(announce()).resolves.toBeNull();
  });

  it("queues nothing while SMTP is not configured", async () => {
    const host = process.env.SMTP_HOST;
    delete process.env.SMTP_HOST;
    try {
      await expect(announce()).resolves.toBeNull();
    } finally {
      process.env.SMTP_HOST = host;
    }
  });

  it("lets only a settings manager change the organisation's switches", async () => {
    const [actor, context] = await as(world.head.userId);
    await expect(
      saveNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS, actor, context),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("sending", () => {
  it("sends once, with a link into the application", async () => {
    const id = (await announce())!;

    await expect(sendDelivery(id, mailer, NOW)).resolves.toBe("SENT");

    expect(smtp.messages).toHaveLength(1);
    expect(smtp.messages[0]!.to).toEqual(["staff@sru.ac.th"]);
    expect(smtp.messages[0]!.text).toContain("คุณได้รับมอบหมายงาน");
    expect(smtp.messages[0]!.text).toMatch(/http:\/\/localhost:3000\/work\/tasks\//);
    await expect(row(id)).resolves.toMatchObject({ status: "SENT", attempts: 1, sentAt: NOW });
    await expect(sendDelivery(id, mailer, NOW)).resolves.toBe("NOT_CLAIMED");
    expect(smtp.messages).toHaveLength(1);
  });

  it("sends one email when several workers take the same job", async () => {
    const id = (await announce())!;

    const outcomes = await Promise.all([1, 2, 3, 4].map(() => sendDelivery(id, mailer, NOW)));

    expect(outcomes.filter((outcome) => outcome === "SENT")).toHaveLength(1);
    expect(smtp.messages).toHaveLength(1);
  });

  it("waits longer after each failure, then succeeds", async () => {
    const id = (await announce())!;
    smtp.rejectNext(2);

    await expect(sendDelivery(id, mailer, NOW)).resolves.toBe("RETRY");
    const first = await row(id);
    expect(first).toMatchObject({ status: "PENDING", attempts: 1, lockedAt: null });
    expect(first.lastError).toContain("Mailbox temporarily unavailable");
    await expect(listDueDeliveryIds(NOW)).resolves.toEqual([]);
    await expect(listDueDeliveryIds(first.nextAttemptAt)).resolves.toEqual([id]);

    await expect(sendDelivery(id, mailer, first.nextAttemptAt)).resolves.toBe("RETRY");
    const second = await row(id);
    const wait = (a: Date, b: Date) => b.getTime() - a.getTime();
    expect(wait(first.nextAttemptAt, second.nextAttemptAt)).toBeGreaterThan(
      wait(NOW, first.nextAttemptAt),
    );

    await expect(sendDelivery(id, mailer, second.nextAttemptAt)).resolves.toBe("SENT");
    await expect(row(id)).resolves.toMatchObject({ attempts: 3, lastError: null });
  });

  it("gives up visibly and lets a manager try again", async () => {
    const id = (await announce())!;
    smtp.rejectNext(MAX_DELIVERY_ATTEMPTS);
    let at = NOW;
    for (let attempt = 1; attempt <= MAX_DELIVERY_ATTEMPTS; attempt += 1) {
      await sendDelivery(id, mailer, at);
      at = new Date((await row(id)).nextAttemptAt.getTime() + 1000);
    }

    await expect(row(id)).resolves.toMatchObject({
      status: "FAILED",
      attempts: MAX_DELIVERY_ATTEMPTS,
    });
    await expect(listDueDeliveryIds(later(100_000))).resolves.toEqual([]);

    const [, head] = await as(world.head.userId);
    await expect(getDeliveryOverview(head)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const [headActor, headContext] = await as(world.head.userId);
    await expect(retryFailedDelivery(id, headActor, headContext, at)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(row(id)).resolves.toMatchObject({ status: "FAILED" });
    const [actor, admin] = await as(world.admin);
    await expect(getDeliveryOverview(admin)).resolves.toMatchObject({
      counts: { FAILED: 1 },
      failures: [{ id }],
    });
    await retryFailedDelivery(id, actor, admin, at);
    await expect(row(id)).resolves.toMatchObject({ status: "PENDING", attempts: 0 });
    await expect(retryFailedDelivery(id, actor, admin, at)).rejects.toMatchObject({
      code: "DELIVERY_NOT_FAILED",
    });
  });

  it("recovers a delivery whose worker died while sending", async () => {
    const id = (await announce())!;
    await prisma.notificationDelivery.update({
      where: { id },
      data: { status: "SENDING", lockedAt: NOW },
    });

    await expect(releaseStaleDeliveries(later(4))).resolves.toBe(0);
    await expect(releaseStaleDeliveries(later(6))).resolves.toBe(1);

    await expect(row(id)).resolves.toMatchObject({ status: "PENDING", attempts: 1 });
    await expect(sendDelivery(id, mailer, later(6))).resolves.toBe("SENT");
  });

  it("does not mail an account disabled after the event", async () => {
    const id = (await announce())!;
    await prisma.user.update({ where: { id: world.staff.userId }, data: { status: "INACTIVE" } });

    await expect(sendDelivery(id, mailer, NOW)).resolves.toBe("SKIPPED");
    expect(smtp.messages).toHaveLength(0);
  });

  it("keeps the SMTP password out of the stored error", async () => {
    const id = (await announce())!;
    const leaking: Mailer = {
      send: async () => {
        throw new Error("auth failed for user with hunter2-secret");
      },
      close: () => undefined,
    };
    process.env.SMTP_PASSWORD = "hunter2-secret";
    try {
      await sendDelivery(id, leaking, NOW);
    } finally {
      delete process.env.SMTP_PASSWORD;
    }

    expect((await row(id)).lastError).not.toContain("hunter2-secret");
  });
});
