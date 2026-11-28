import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/modules/identity/permissions";
import { SYSTEM_ROLES } from "@/modules/identity/roles";

/**
 * Seeds the identity reference data (permissions + roles) into the test
 * database. Mirrors prisma/seed.ts but is callable from test setup.
 */
export async function seedIdentityData(): Promise<void> {
  const permissionIds = new Map<string, string>();

  for (const permission of PERMISSIONS) {
    const row = await prisma.permission.upsert({
      where: { code: permission.code },
      update: { name: permission.name, module: permission.module, action: permission.action },
      create: permission,
      select: { id: true, code: true },
    });
    permissionIds.set(row.code, row.id);
  }

  for (const definition of SYSTEM_ROLES) {
    const role = await prisma.role.upsert({
      where: { code: definition.code },
      update: {
        name: definition.name,
        description: definition.description,
        isSystem: definition.isSystem,
      },
      create: {
        code: definition.code,
        name: definition.name,
        description: definition.description,
        isSystem: definition.isSystem,
      },
      select: { id: true },
    });

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });

    await prisma.rolePermission.createMany({
      data: definition.permissions.map((code) => ({
        roleId: role.id,
        permissionId: permissionIds.get(code) as string,
      })),
    });
  }
}

/** Removes all user-facing rows, leaving the reference data intact. */
export async function clearUsers(): Promise<void> {
  await prisma.auditLog.deleteMany();
  await prisma.loginHistory.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.authAccount.deleteMany();
  await prisma.userProfile.deleteMany();
  await prisma.user.deleteMany();
}

export async function createActor(displayName = "ผู้ดูแลระบบทดสอบ"): Promise<string> {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } });

  const actor = await prisma.user.create({
    data: {
      username: `actor-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      status: "ACTIVE",
      profile: { create: { displayName } },
      roles: { create: { roleId: role.id, scope: "ALL" } },
    },
  });

  return actor.id;
}
