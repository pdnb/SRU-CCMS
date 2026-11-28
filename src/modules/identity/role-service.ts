import "server-only";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { ALL_PERMISSION_CODES, isPermissionCode } from "@/modules/identity/permissions";
import { SUPER_ADMIN_ROLE } from "@/modules/identity/roles";
import type { CreateRoleInput } from "@/modules/identity/schemas";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";

export interface RoleListRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissionCount: number;
  userCount: number;
  updatedAt: Date;
}

export async function listRoles() {
  const roles = await prisma.role.findMany({
    orderBy: [{ isSystem: "desc" }, { code: "asc" }],
    include: {
      _count: { select: { permissions: true, users: true } },
    },
  });

  return roles.map<RoleListRow>((role) => ({
    id: role.id,
    code: role.code,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissionCount: role._count.permissions,
    userCount: role._count.users,
    updatedAt: role.updatedAt,
  }));
}

export async function getRoleDetail(roleId: string) {
  const role = await prisma.role.findUnique({
    where: { id: roleId },
    include: {
      permissions: { include: { permission: true } },
      users: {
        orderBy: { assignedAt: "desc" },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
              status: true,
              profile: { select: { displayName: true } },
            },
          },
        },
      },
    },
  });

  if (!role) {
    throw new AppError("ไม่พบบทบาทที่ระบุ", { code: "ROLE_NOT_FOUND", httpStatus: 404 });
  }

  return role;
}

export async function listPermissions() {
  return prisma.permission.findMany({ orderBy: [{ module: "asc" }, { code: "asc" }] });
}

export async function listRoleOptions() {
  return prisma.role.findMany({
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, isSystem: true },
  });
}

async function resolvePermissionIds(codes: readonly string[]): Promise<Map<string, string>> {
  const uniqueCodes = [...new Set(codes)];

  for (const code of uniqueCodes) {
    if (!isPermissionCode(code)) {
      throw new AppError(`สิทธิ์ไม่ถูกต้อง: ${code}`, { code: "INVALID_PERMISSION", httpStatus: 400 });
    }
  }

  const permissions = await prisma.permission.findMany({
    where: { code: { in: uniqueCodes } },
    select: { id: true, code: true },
  });

  if (permissions.length !== uniqueCodes.length) {
    throw new AppError("สิทธิ์บางรายการไม่มีอยู่ในระบบ กรุณารีเฟรชแล้วลองใหม่", {
      code: "INVALID_PERMISSION",
      httpStatus: 400,
    });
  }

  return new Map(permissions.map((permission) => [permission.code, permission.id]));
}

export async function createRole(input: CreateRoleInput, actor: ActorContext): Promise<string> {
  const permissionCodes = [...new Set(input.permissionCodes)];
  const permissionIds = await resolvePermissionIds(permissionCodes);

  try {
    const role = await prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description,
          isSystem: false,
        },
      });

      if (permissionCodes.length > 0) {
        await tx.rolePermission.createMany({
          data: permissionCodes.map((code) => ({
            roleId: created.id,
            permissionId: permissionIds.get(code) as string,
          })),
        });
      }

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "role.created",
          entityType: "role",
          entityId: created.id,
          changes: { code: created.code, name: created.name, permissions: permissionCodes },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    return role.id;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw new AppError("รหัสบทบาทนี้ถูกใช้งานแล้ว", { code: "DUPLICATE_ROLE", httpStatus: 409 });
    }
    throw error;
  }
}

export async function updateRole(
  roleId: string,
  input: { name: string; description?: string },
  actor: ActorContext,
): Promise<void> {
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) {
    throw new AppError("ไม่พบบทบาทที่ระบุ", { code: "ROLE_NOT_FOUND", httpStatus: 404 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.role.update({
      where: { id: roleId },
      data: { name: input.name, description: input.description ?? null },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "role.updated",
        entityType: "role",
        entityId: roleId,
        changes: {
          nameBefore: role.name,
          nameAfter: input.name,
          descriptionBefore: role.description,
          descriptionAfter: input.description ?? null,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function setRolePermissions(
  roleId: string,
  permissionCodes: readonly string[],
  actor: ActorContext,
): Promise<void> {
  const role = await prisma.role.findUnique({
    where: { id: roleId },
    include: { permissions: { include: { permission: true } } },
  });

  if (!role) {
    throw new AppError("ไม่พบบทบาทที่ระบุ", { code: "ROLE_NOT_FOUND", httpStatus: 404 });
  }

  const uniqueCodes = [...new Set(permissionCodes)];

  // SUPER_ADMIN must remain omnipotent; otherwise the system can be locked out.
  if (role.code === SUPER_ADMIN_ROLE) {
    const complete = ALL_PERMISSION_CODES.every((code) => uniqueCodes.includes(code));
    if (!complete) {
      throw new AppError("บทบาทผู้ดูแลระบบสูงสุดต้องมีสิทธิ์ครบทุกอย่าง", {
        code: "SUPER_ADMIN_PERMISSIONS_FIXED",
        httpStatus: 400,
      });
    }
  }

  const permissionIds = await resolvePermissionIds(uniqueCodes);
  const before = role.permissions.map((entry) => entry.permission.code).sort();

  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId } });

    if (uniqueCodes.length > 0) {
      await tx.rolePermission.createMany({
        data: uniqueCodes.map((code) => ({
          roleId,
          permissionId: permissionIds.get(code) as string,
        })),
      });
    }

    // Everyone holding this role must re-authenticate to pick up the change.
    await tx.user.updateMany({
      where: { roles: { some: { roleId } } },
      data: { sessionVersion: { increment: 1 } },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "role.permissions_changed",
        entityType: "role",
        entityId: roleId,
        changes: {
          before,
          after: [...uniqueCodes].sort(),
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function deleteRole(roleId: string, actor: ActorContext): Promise<void> {
  const role = await prisma.role.findUnique({
    where: { id: roleId },
    include: { _count: { select: { users: true } } },
  });

  if (!role) {
    throw new AppError("ไม่พบบทบาทที่ระบุ", { code: "ROLE_NOT_FOUND", httpStatus: 404 });
  }

  if (role.isSystem) {
    throw new AppError("ไม่สามารถลบบทบาทระบบได้", {
      code: "SYSTEM_ROLE_DELETE",
      httpStatus: 400,
    });
  }

  if (role._count.users > 0) {
    throw new AppError("ไม่สามารถลบบทบาทที่ยังมีผู้ใช้งานอยู่ได้", {
      code: "ROLE_IN_USE",
      httpStatus: 400,
    });
  }

  if ((await prisma.approvalWorkflowStep.count({ where: { roleId } })) > 0) {
    throw new AppError("ไม่สามารถลบบทบาทที่ถูกใช้เป็นผู้อนุมัติในขั้นตอนอนุมัติงาน", {
      code: "ROLE_IN_WORKFLOW",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.role.delete({ where: { id: roleId } });
    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "role.deleted",
        entityType: "role",
        entityId: roleId,
        changes: { code: role.code, name: role.name },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}
