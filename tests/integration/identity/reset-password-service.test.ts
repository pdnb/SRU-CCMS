import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { hashPassword } from "@/modules/identity/password";
import {
  changeOwnPassword,
  createPasswordResetLink,
  requestPasswordReset,
  resetPassword,
} from "@/modules/identity/reset-password-service";
import { clearUsers, createActor, seedIdentityData } from "../helpers/seed";

const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;

describe("password reset workflow (PostgreSQL)", () => {
  let actorId: string;

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    await clearUsers();
    actorId = await createActor();
  });

  afterAll(async () => {
    await clearUsers();
    await prisma.$disconnect();
  });

  const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

  async function createUser(email: string) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    return prisma.user.create({
      data: {
        username: `rp-${unique()}`,
        email,
        status: "ACTIVE",
        passwordHash: await hashPassword("OldPassw0rd!"),
        profile: { create: { displayName: "ผู้ใช้ทดสอบ" } },
        roles: { create: { roleId: role.id, scope: "ALL" } },
      },
    });
  }

  it("creates a single-use token through the public request (non-production returns a dev URL)", async () => {
    const email = `reset-${unique()}@sru.ac.th`;
    await createUser(email);

    const result = await requestPasswordReset(email, meta);

    expect(result.requested).toBe(true);
    expect(result.developmentResetUrl).toBeDefined();

    const tokens = await prisma.passwordResetToken.findMany();
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.usedAt).toBeNull();
  });

  it("does not reveal whether an account exists", async () => {
    const result = await requestPasswordReset(`nobody-${unique()}@sru.ac.th`, meta);

    expect(result).toEqual({ requested: true });
    await expect(prisma.passwordResetToken.count()).resolves.toBe(0);
  });

  it("stops issuing tokens after the per-identifier rate limit", async () => {
    const email = `limited-${unique()}@sru.ac.th`;
    await createUser(email);

    for (let i = 0; i < 5; i += 1) {
      await requestPasswordReset(email, meta);
    }

    const tokensAfterLimit = await prisma.passwordResetToken.count();
    const blocked = await requestPasswordReset(email, meta);

    expect(blocked.requested).toBe(true);
    await expect(prisma.passwordResetToken.count()).resolves.toBe(tokensAfterLimit);
  });

  it("completes a reset, sets the password and invalidates the token", async () => {
    const email = `complete-${unique()}@sru.ac.th`;
    const user = await createUser(email);

    const result = await createPasswordResetLink(user.id, {
      actorUserId: actorId,
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
    });

    const token = new URL(result.url).searchParams.get("token")!;
    await resetPassword(token, "NewPassw0rd!", meta);

    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.mustChangePassword).toBe(false);
    expect(updated.sessionVersion).toBe(user.sessionVersion + 1);

    // Token is single-use.
    await expect(resetPassword(token, "AnotherPassw0rd!", meta)).rejects.toMatchObject({
      code: "INVALID_RESET_TOKEN",
    });
  });

  it("changes a password with the current password and revokes sessions", async () => {
    const user = await createUser(`change-${unique()}@sru.ac.th`);

    await changeOwnPassword(user.id, "OldPassw0rd!", "NewPassw0rd!", meta);

    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.sessionVersion).toBe(user.sessionVersion + 1);

    await expect(
      changeOwnPassword(user.id, "OldPassw0rd!", "ThirdPassw0rd!", meta),
    ).rejects.toMatchObject({
      code: "INVALID_CURRENT_PASSWORD",
    });
  });

  it("rejects reusing the current password", async () => {
    const user = await createUser(`reuse-${unique()}@sru.ac.th`);

    await expect(
      changeOwnPassword(user.id, "OldPassw0rd!", "OldPassw0rd!", meta),
    ).rejects.toMatchObject({ code: "PASSWORD_REUSED" });
  });
});
