import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { seedIdentityData } from "../helpers/seed";
import { makeUser, resetDatabaseRows } from "../helpers/work";

let userId: string;

beforeAll(seedIdentityData);
beforeEach(async () => {
  await resetDatabaseRows();
  userId = (await makeUser([["STAFF", "SELF"]])).userId;
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const notification = (over: Record<string, unknown> = {}) =>
  prisma.notification.create({
    data: {
      userId,
      type: "TASK_ASSIGNED",
      category: "TASK",
      title: "ได้รับมอบหมายงาน",
      body: "TSK-1 งานทดสอบ",
      linkPath: "/work/tasks/1",
      entityType: "task",
      entityId: crypto.randomUUID(),
      ...over,
    },
  });

const delivery = async (over: Record<string, unknown> = {}) =>
  prisma.notificationDelivery.create({
    data: { notificationId: (await notification()).id, ...over },
  });

const token = (over: Record<string, unknown> = {}) =>
  prisma.apiToken.create({
    data: {
      name: "ระบบภายนอก",
      userId,
      createdById: userId,
      tokenHash: crypto.randomUUID().replaceAll("-", "").padEnd(64, "a"),
      prefix: "sruccms_abc",
      scopes: ["tickets:read"],
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
      ...over,
    },
  });

describe("notification rules in PostgreSQL", () => {
  it.each(["https://evil.example/x", "//evil.example/x", "javascript:alert(1)", ""])(
    "rejects the link %j",
    async (linkPath) => {
      await expect(notification({ linkPath })).rejects.toThrow(/notifications_internal_link/);
    },
  );

  it("rejects an empty title", async () => {
    await expect(notification({ title: "  " })).rejects.toThrow(/notifications_text/);
  });

  it("only lets the read time of a notification change", async () => {
    const row = await notification();

    await expect(
      prisma.notification.update({ where: { id: row.id }, data: { readAt: new Date() } }),
    ).resolves.toBeTruthy();
    await expect(
      prisma.notification.update({ where: { id: row.id }, data: { title: "แก้ข้อความ" } }),
    ).rejects.toThrow(/notification is immutable/);
  });

  it("accepts SENT only with a send time", async () => {
    await expect(delivery({ status: "SENT" })).rejects.toThrow(/notification_deliveries_sent/);
    await expect(delivery({ status: "SENT", sentAt: new Date() })).resolves.toBeTruthy();
  });

  it("rejects negative attempts and a claim without a lock time", async () => {
    await expect(delivery({ attempts: -1 })).rejects.toThrow(/notification_deliveries_attempts/);
    await expect(delivery({ status: "SENDING" })).rejects.toThrow(/notification_deliveries_claim/);
  });
});

describe("API token rules in PostgreSQL", () => {
  it("rejects unknown or empty scopes", async () => {
    await expect(token({ scopes: ["admin:all"] })).rejects.toThrow(/api_tokens_scopes/);
    await expect(token({ scopes: [] })).rejects.toThrow(/api_tokens_scopes/);
  });

  it("requires an expiry within 366 days", async () => {
    await expect(token({ expiresAt: new Date(Date.now() - 1000) })).rejects.toThrow(
      /api_tokens_lifetime/,
    );
    await expect(token({ expiresAt: new Date(Date.now() + 400 * 86_400_000) })).rejects.toThrow(
      /api_tokens_lifetime/,
    );
  });

  it("never widens or revives a token", async () => {
    const row = await token();
    const update = (data: Record<string, unknown>) =>
      prisma.apiToken.update({ where: { id: row.id }, data });

    await expect(update({ scopes: ["tickets:read", "tickets:create"] })).rejects.toThrow(
      /api token is immutable/,
    );
    await expect(update({ expiresAt: new Date(Date.now() + 90 * 86_400_000) })).rejects.toThrow(
      /api token is immutable/,
    );
    await expect(update({ lastUsedAt: new Date() })).resolves.toBeTruthy();
    await expect(update({ revokedAt: new Date(), revokedById: userId })).resolves.toBeTruthy();
    await expect(update({ revokedAt: null, revokedById: null })).rejects.toThrow(
      /api token is immutable/,
    );
  });
});
