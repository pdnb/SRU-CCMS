/**
 * Timestamps must reach PostgreSQL as the intended UTC instant whatever time
 * zone the database server defaults to. A Prisma round trip alone cannot show
 * this: the driver adapter shifts writes and reads by the same amount.
 */
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";

const KEY = "test.timezone";

describe("database timestamps (PostgreSQL)", () => {
  afterAll(async () => {
    await prisma.systemSetting.deleteMany({ where: { key: KEY } });
    await prisma.$disconnect();
  });

  it("stores exactly the instant the application sent", async () => {
    const sent = new Date("2026-01-15T12:00:00.000Z");
    const row = await prisma.systemSetting.create({
      data: { key: KEY, value: 1, createdAt: sent },
    });

    const [stored] = await prisma.$queryRaw<Array<{ epoch: string }>>`
      SELECT extract(epoch from created_at)::bigint::text AS epoch
      FROM system_settings WHERE id = ${row.id}::uuid`;

    expect(Number(stored!.epoch)).toBe(sent.getTime() / 1000);
  });

  it("reads a time written by the database itself as the same instant", async () => {
    const [row] = await prisma.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;

    expect(Math.abs(row!.now.getTime() - Date.now())).toBeLessThan(60_000);
  });
});
