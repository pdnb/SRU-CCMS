import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { hashPassword } from "@/modules/identity/password";
import { authenticateCredentials, resolveGoogleLogin } from "@/modules/identity/auth-service";
import { clearUsers, seedIdentityData } from "../helpers/seed";

const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;

async function createPasswordUser(username: string, password: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });

  return prisma.user.create({
    data: {
      username,
      status: "ACTIVE",
      passwordHash: await hashPassword(password),
      profile: { create: { displayName: username } },
      roles: { create: { roleId: role.id, scope: "ALL" } },
    },
  });
}

describe("authenticateCredentials (PostgreSQL + Redis)", () => {
  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    await clearUsers();
  });

  afterAll(async () => {
    await clearUsers();
    await prisma.$disconnect();
  });

  const meta = (ip: string) => ({ ipAddress: ip, userAgent: "vitest" });

  it("returns an access snapshot on success and records history + audit", async () => {
    const username = `login-${unique()}`;
    await createPasswordUser(username, "S3cure!Password");

    const access = await authenticateCredentials({
      identifier: username,
      password: "S3cure!Password",
      ...meta(`192.0.2.${Math.floor(Math.random() * 250) + 1}`),
    });

    expect(access.username).toBe(username);
    expect(access.permissions).toContain("dashboard.view");

    const history = await prisma.loginHistory.findFirst({
      where: { usernameAttempted: username, success: true },
    });
    expect(history).not.toBeNull();

    const audit = await prisma.auditLog.findFirst({ where: { action: "auth.login.succeeded" } });
    expect(audit).not.toBeNull();
  });

  it("rejects an unknown user without revealing existence", async () => {
    await expect(
      authenticateCredentials({
        identifier: `ghost-${unique()}`,
        password: "whatever",
        ...meta("10.9.8.7"),
      }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
  });

  it("locks the account after five failed attempts", async () => {
    const username = `lock-${unique()}`;
    await createPasswordUser(username, "S3cure!Password");
    const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;

    for (let i = 0; i < 4; i += 1) {
      await expect(
        authenticateCredentials({ identifier: username, password: "wrong-password", ...meta(ip) }),
      ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    }

    await expect(
      authenticateCredentials({ identifier: username, password: "wrong-password", ...meta(ip) }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });

    const user = await prisma.user.findUniqueOrThrow({ where: { username } });
    expect(user.lockedUntil).not.toBeNull();
    expect(user.failedLoginAttempts).toBeGreaterThanOrEqual(5);

    // Even the correct password is rejected while locked.
    await expect(
      authenticateCredentials({ identifier: username, password: "S3cure!Password", ...meta(ip) }),
    ).rejects.toMatchObject({ code: "ACCOUNT_LOCKED" });
  });

  it("rejects an inactive account", async () => {
    const username = `inactive-${unique()}`;
    await createPasswordUser(username, "S3cure!Password");
    await prisma.user.update({ where: { username }, data: { status: "INACTIVE" } });

    await expect(
      authenticateCredentials({
        identifier: username,
        password: "S3cure!Password",
        ...meta("172.16.0.9"),
      }),
    ).rejects.toMatchObject({ code: "ACCOUNT_INACTIVE" });
  });
});

describe("resolveGoogleLogin (PostgreSQL)", () => {
  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    await clearUsers();
    process.env.AUTH_GOOGLE_AUTO_PROVISION = "false";
  });

  afterAll(async () => {
    await clearUsers();
    await prisma.$disconnect();
  });

  const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

  it("denies an un-provisioned email by default", async () => {
    const result = await resolveGoogleLogin(
      {
        providerAccountId: `sub-${unique()}`,
        email: `user-${unique()}@sru.ac.th`,
        emailVerified: true,
        displayName: "x",
        avatarUrl: null,
      },
      meta,
    );

    expect(result).toMatchObject({ ok: false, reason: "not_provisioned" });
  });

  it("provisions a SERVICE_USER when auto-provision is enabled", async () => {
    process.env.AUTH_GOOGLE_AUTO_PROVISION = "true";
    const email = `provision-${unique()}@sru.ac.th`;

    const result = await resolveGoogleLogin(
      {
        providerAccountId: `sub-${unique()}`,
        email,
        emailVerified: true,
        displayName: "ผู้ใช้ใหม่",
        avatarUrl: null,
      },
      meta,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.access.email).toBe(email);
    expect(result.access.roles.map((role) => role.code)).toContain("SERVICE_USER");

    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { accounts: true },
    });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(user.accounts).toHaveLength(1);
    expect(user.accounts[0]?.provider).toBe("google");
  });

  it("links a verified Google account to an existing local user", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    const email = `link-${unique()}@sru.ac.th`;

    const user = await prisma.user.create({
      data: {
        email,
        username: `link-${unique()}`,
        status: "ACTIVE",
        passwordHash: await hashPassword("S3cure!Password"),
        profile: { create: { displayName: "ผู้ใช้เดิม" } },
        roles: { create: { roleId: role.id, scope: "ALL" } },
      },
    });

    const result = await resolveGoogleLogin(
      {
        providerAccountId: `sub-${unique()}`,
        email,
        emailVerified: true,
        displayName: "ผู้ใช้เดิม",
        avatarUrl: null,
      },
      meta,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.access.id).toBe(user.id);

    const account = await prisma.authAccount.findFirst({
      where: { userId: user.id, provider: "google" },
    });
    expect(account).not.toBeNull();
  });

  it("rejects an unverified email even if a local user matches", async () => {
    const email = `unverified-${unique()}@sru.ac.th`;

    const result = await resolveGoogleLogin(
      {
        providerAccountId: `sub-${unique()}`,
        email,
        emailVerified: false,
        displayName: "x",
        avatarUrl: null,
      },
      meta,
    );

    expect(result).toMatchObject({ ok: false, reason: "unverified_email" });
  });
});
