import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { SUPER_ADMIN_ROLE } from "@/modules/identity/roles";
import {
  assignRoles,
  createUser,
  forceSignOut,
  setPasswordByAdmin,
  setUserStatus,
  unlockUser,
  updateUser,
} from "@/modules/identity/user-service";
import { verifyPassword } from "@/modules/identity/password";
import {
  createRole,
  deleteRole,
  setRolePermissions,
  updateRole,
} from "@/modules/identity/role-service";
import { clearUsers, createActor, seedIdentityData } from "../helpers/seed";

const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;

describe("user service (PostgreSQL)", () => {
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

  const actor = () => ({ actorUserId: actorId, ipAddress: "127.0.0.1", userAgent: "vitest" });

  it("creates a user with profile, roles and an audit record", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });

    const id = await createUser(
      {
        username: `user-${unique()}`,
        email: undefined,
        displayName: "สมชาย ใจดี",
        password: "TempPassw0rd!",
        roleIds: [role.id],
        mustChangePassword: true,
      },
      actor(),
    );

    const user = await prisma.user.findUniqueOrThrow({
      where: { id },
      include: { profile: true, roles: { include: { role: true } } },
    });

    expect(user.profile?.displayName).toBe("สมชาย ใจดี");
    expect(user.roles.map((assignment) => assignment.role.code)).toEqual(["STAFF"]);
    expect(user.mustChangePassword).toBe(true);
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    const audit = await prisma.auditLog.findFirst({
      where: { action: "user.created", entityId: id },
    });
    expect(audit).not.toBeNull();
  });

  it("rejects a duplicate username", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    const username = `dup-${unique()}`;

    await createUser(
      { username, displayName: "คนแรก", password: "TempPassw0rd!", roleIds: [role.id] },
      actor(),
    );

    await expect(
      createUser(
        { username, displayName: "คนที่สอง", password: "TempPassw0rd!", roleIds: [role.id] },
        actor(),
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_IDENTIFIER" });
  });

  it("increments sessionVersion when roles change", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: SUPER_ADMIN_ROLE } });

    const id = await createUser(
      {
        username: `sv-${unique()}`,
        displayName: "x",
        password: "TempPassw0rd!",
        roleIds: [role.id],
      },
      actor(),
    );

    const before = await prisma.user.findUniqueOrThrow({ where: { id } });

    await assignRoles(
      { userId: id, assignments: [{ roleId: adminRole.id, scope: "ALL" }] },
      actor(),
    );

    const after = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
  });

  it("refuses to remove the last active SUPER_ADMIN", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });

    await expect(
      assignRoles({ userId: actorId, assignments: [{ roleId: role.id, scope: "ALL" }] }, actor()),
    ).rejects.toMatchObject({ code: "LAST_SUPER_ADMIN" });
  });

  it("refuses to deactivate the last active SUPER_ADMIN", async () => {
    // A non-super administrator (bystander) attempts to deactivate the only
    // SUPER_ADMIN. This must hit the last-admin guard, not the self guard.
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    const bystander = await prisma.user.create({
      data: {
        username: `bystander-${unique()}`,
        status: "ACTIVE",
        profile: { create: { displayName: "ผู้เฝ้าดู" } },
        roles: { create: { roleId: role.id, scope: "ALL" } },
      },
    });

    await expect(
      setUserStatus(actorId, "INACTIVE", {
        actorUserId: bystander.id,
        ipAddress: "127.0.0.1",
        userAgent: "vitest",
      }),
    ).rejects.toMatchObject({ code: "LAST_SUPER_ADMIN" });
  });

  it("refuses self-deactivation", async () => {
    // Make another SUPER_ADMIN so the last-admin guard is not the blocker.
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: SUPER_ADMIN_ROLE } });
    const second = await createUser(
      {
        username: `sa2-${unique()}`,
        displayName: "admin2",
        password: "TempPassw0rd!",
        roleIds: [adminRole.id],
      },
      actor(),
    );

    await expect(
      setUserStatus(second, "INACTIVE", { ...actor(), actorUserId: second }),
    ).rejects.toMatchObject({
      code: "SELF_DEACTIVATION",
    });
  });

  it("updates profile fields and clears email verification on email change", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    const id = await createUser(
      {
        username: `upd-${unique()}`,
        displayName: "ก่อนแก้",
        password: "TempPassw0rd!",
        roleIds: [role.id],
      },
      actor(),
    );

    await updateUser(
      {
        userId: id,
        email: `new-${unique()}@sru.ac.th`,
        displayName: "หลังแก้",
      },
      actor(),
    );

    const user = await prisma.user.findUniqueOrThrow({ where: { id }, include: { profile: true } });
    expect(user.profile?.displayName).toBe("หลังแก้");
    expect(user.emailVerifiedAt).toBeNull();
  });

  it("sets a temporary password, forces a change and revokes sessions", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    const id = await createUser(
      {
        username: `pwd-${unique()}`,
        displayName: "ตั้งรหัสใหม่",
        password: "TempPassw0rd!",
        roleIds: [role.id],
      },
      actor(),
    );
    const before = await prisma.user.findUniqueOrThrow({ where: { id } });

    await setPasswordByAdmin(id, "AnotherPassw0rd!", actor());

    const after = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    expect(after.mustChangePassword).toBe(true);
    await expect(verifyPassword(after.passwordHash!, "AnotherPassw0rd!")).resolves.toBe(true);
  });

  it("revokes sessions and unlocks a locked account", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    const id = await createUser(
      {
        username: `lock-${unique()}`,
        displayName: "ล็อก",
        password: "TempPassw0rd!",
        roleIds: [role.id],
      },
      actor(),
    );

    await prisma.user.update({
      where: { id },
      data: { failedLoginAttempts: 5, lockedUntil: new Date(Date.now() + 60_000) },
    });

    const before = await prisma.user.findUniqueOrThrow({ where: { id } });
    await unlockUser(id, actor());
    await forceSignOut(id, actor());

    const after = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(after.failedLoginAttempts).toBe(0);
    expect(after.lockedUntil).toBeNull();
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
  });
});

describe("role service (PostgreSQL)", () => {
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

  const actor = () => ({ actorUserId: actorId, ipAddress: "127.0.0.1", userAgent: "vitest" });

  it("creates and deletes a custom role", async () => {
    const permission = await prisma.permission.findFirstOrThrow();

    const id = await createRole(
      {
        code: `CUSTOM_${unique()}`.toUpperCase().replaceAll("-", "_"),
        name: "บทบาททดสอบ",
        permissionCodes: [permission.code],
      },
      actor(),
    );

    const role = await prisma.role.findUniqueOrThrow({
      where: { id },
      include: { permissions: true },
    });
    expect(role.isSystem).toBe(false);
    expect(role.permissions).toHaveLength(1);

    await deleteRole(id, actor());
    await expect(prisma.role.findUnique({ where: { id } })).resolves.toBeNull();
  });

  it("refuses to delete a system role", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: "STAFF" } });
    await expect(deleteRole(role.id, actor())).rejects.toMatchObject({
      code: "SYSTEM_ROLE_DELETE",
    });
  });

  it("refuses to delete a role that still has users", async () => {
    const id = await createRole(
      {
        code: `INUSE_${unique()}`.toUpperCase().replaceAll("-", "_"),
        name: "ใช้งานอยู่",
        permissionCodes: [],
      },
      actor(),
    );

    await prisma.userRole.create({
      data: { userId: actorId, roleId: id, scope: "ALL" },
    });

    await expect(deleteRole(id, actor())).rejects.toMatchObject({ code: "ROLE_IN_USE" });
  });

  it("updates role permissions and revokes sessions of role holders", async () => {
    const [permissionA, permissionB] = await prisma.permission.findMany({ take: 2 });
    const id = await createRole(
      {
        code: `PERM_${unique()}`.toUpperCase().replaceAll("-", "_"),
        name: "บทบาทสิทธิ์",
        permissionCodes: [permissionA!.code],
      },
      actor(),
    );
    await prisma.userRole.create({ data: { userId: actorId, roleId: id, scope: "ALL" } });
    const before = await prisma.user.findUniqueOrThrow({ where: { id: actorId } });

    await setRolePermissions(id, [permissionB!.code], actor());

    const role = await prisma.role.findUniqueOrThrow({
      where: { id },
      include: { permissions: { include: { permission: true } } },
    });
    expect(role.permissions.map((entry) => entry.permission.code)).toEqual([permissionB!.code]);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: actorId } });
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
  });

  it("refuses to strip permissions from SUPER_ADMIN", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: SUPER_ADMIN_ROLE } });
    const permission = await prisma.permission.findFirstOrThrow();

    await expect(setRolePermissions(role.id, [permission.code], actor())).rejects.toMatchObject({
      code: "SUPER_ADMIN_PERMISSIONS_FIXED",
    });
  });

  it("updates the role name and writes an audit entry", async () => {
    const id = await createRole(
      {
        code: `RENAME_${unique()}`.toUpperCase().replaceAll("-", "_"),
        name: "ชื่อเดิม",
        permissionCodes: [],
      },
      actor(),
    );

    await updateRole(id, { name: "ชื่อใหม่", description: "อัปเดตแล้ว" }, actor());

    const role = await prisma.role.findUniqueOrThrow({ where: { id } });
    expect(role.name).toBe("ชื่อใหม่");
    expect(role.description).toBe("อัปเดตแล้ว");
    await expect(
      prisma.auditLog.findFirst({ where: { action: "role.updated", entityId: id } }),
    ).resolves.not.toBeNull();
  });

  it("exposes AppError with a Thai message and status code", () => {
    const error = new AppError("ไม่พบข้อมูล", { code: "NOT_FOUND", httpStatus: 404 });
    expect(error.httpStatus).toBe(404);
    expect(error.code).toBe("NOT_FOUND");
  });
});
