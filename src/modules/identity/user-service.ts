import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { hashPassword, validatePassword } from "@/modules/identity/password";
import type {
  AssignRolesInput,
  CreateUserInput,
  UpdateUserInput,
  UserListQuery,
} from "@/modules/identity/schemas";
import { writeAudit } from "@/modules/identity/audit-service";
import type { AuthRequestMeta } from "@/modules/identity/auth-service";
import { buildUserAccess, displayNameOf, type UserAccess } from "@/modules/identity/access";
import { SUPER_ADMIN_ROLE } from "@/modules/identity/roles";
import { userAccessInclude } from "@/modules/identity/user-access-service";

export interface ActorContext extends AuthRequestMeta {
  actorUserId: string;
}

export interface UserListRow {
  id: string;
  username: string | null;
  email: string | null;
  displayName: string;
  status: "ACTIVE" | "INACTIVE";
  roles: Array<{ code: string; name: string; scope: string }>;
  lastLoginAt: Date | null;
  lockedUntil: Date | null;
  createdAt: Date;
}

export interface PaginatedUsers {
  rows: UserListRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function assertPassword(
  password: string,
  context: { username?: string | null; email?: string | null; displayName?: string | null },
): void {
  const result = validatePassword(password, context);
  if (!result.valid) {
    throw new AppError(result.errors[0] ?? "รหัสผ่านไม่เป็นไปตามข้อกำหนด", {
      code: "WEAK_PASSWORD",
      httpStatus: 400,
    });
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

function toCreateError(error: unknown): never {
  if (isUniqueConstraintError(error)) {
    throw new AppError("ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้งานแล้ว", {
      code: "DUPLICATE_IDENTIFIER",
      httpStatus: 409,
    });
  }
  throw error;
}

export async function listUsers(query: UserListQuery): Promise<PaginatedUsers> {
  const where: Prisma.UserWhereInput = {};

  if (query.status === "ACTIVE") {
    where.status = "ACTIVE";
  } else if (query.status === "INACTIVE") {
    where.status = "INACTIVE";
  } else if (query.status === "LOCKED") {
    where.status = "ACTIVE";
    where.lockedUntil = { gt: new Date() };
  }

  if (query.roleCode) {
    where.roles = { some: { role: { code: query.roleCode } } };
  }

  if (query.q) {
    where.OR = [
      { username: { contains: query.q, mode: "insensitive" } },
      { email: { contains: query.q, mode: "insensitive" } },
      { profile: { displayName: { contains: query.q, mode: "insensitive" } } },
      { profile: { firstName: { contains: query.q, mode: "insensitive" } } },
      { profile: { lastName: { contains: query.q, mode: "insensitive" } } },
    ];
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        profile: true,
        roles: { include: { role: { select: { code: true, name: true } } } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return {
    rows: users.map((user) => ({
      id: user.id,
      username: user.username,
      email: user.email,
      displayName: displayNameOf(user),
      status: user.status,
      roles: user.roles.map((assignment) => ({
        code: assignment.role.code,
        name: assignment.role.name,
        scope: assignment.scope,
      })),
      lastLoginAt: user.lastLoginAt,
      lockedUntil: user.lockedUntil,
      createdAt: user.createdAt,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export type UserDetail = Prisma.UserGetPayload<{
  include: typeof userAccessInclude & {
    accounts: true;
    loginHistory: { take: number; orderBy: { createdAt: "desc" } };
  };
}>;

export async function getUserDetail(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      ...userAccessInclude,
      accounts: true,
      loginHistory: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });

  if (!user) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  return user;
}

export async function createUser(input: CreateUserInput, actor: ActorContext): Promise<string> {
  assertPassword(input.password, {
    username: input.username,
    email: input.email,
    displayName: input.displayName,
  });

  const roleIds = [...new Set(input.roleIds)];
  if (roleIds.length === 0) {
    throw new AppError("กรุณากำหนดบทบาทอย่างน้อย 1 บทบาท", {
      code: "ROLE_REQUIRED",
      httpStatus: 400,
    });
  }

  const roles = await prisma.role.findMany({ where: { id: { in: roleIds } } });
  if (roles.length !== roleIds.length) {
    throw new AppError("บทบาทที่เลือกไม่ถูกต้อง", { code: "INVALID_ROLE", httpStatus: 400 });
  }

  const passwordHash = await hashPassword(input.password);
  const email = input.email && input.email.length > 0 ? input.email : null;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: input.username,
          email,
          passwordHash,
          status: "ACTIVE",
          mustChangePassword: input.mustChangePassword ?? true,
          passwordChangedAt: new Date(),
          profile: {
            create: {
              displayName: input.displayName,
              firstName: input.firstName,
              lastName: input.lastName,
              phone: input.phone,
              positionTitle: input.positionTitle,
            },
          },
          roles: {
            create: roleIds.map((roleId) => ({
              roleId,
              scope: "ALL" as const,
              assignedById: actor.actorUserId,
            })),
          },
        },
        include: userAccessInclude,
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "user.created",
          entityType: "user",
          entityId: user.id,
          changes: {
            username: user.username,
            email: user.email,
            displayName: input.displayName,
            roles: roles.map((role) => role.code),
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return user;
    });

    return created.id;
  } catch (error) {
    toCreateError(error);
  }
}

export async function updateUser(input: UpdateUserInput, actor: ActorContext): Promise<void> {
  const existing = await prisma.user.findUnique({
    where: { id: input.userId },
    include: { profile: true },
  });

  if (!existing) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  const email = input.email && input.email.length > 0 ? input.email : null;
  const emailChanged = email !== existing.email;

  if (email) {
    const duplicate = await prisma.user.findFirst({
      where: { email, id: { not: input.userId } },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError("อีเมลนี้ถูกใช้งานโดยผู้ใช้อื่นแล้ว", {
        code: "DUPLICATE_EMAIL",
        httpStatus: 409,
      });
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: input.userId },
        data: {
          email,
          ...(emailChanged ? { emailVerifiedAt: null } : {}),
        },
      });

      await tx.userProfile.upsert({
        where: { userId: input.userId },
        update: {
          displayName: input.displayName,
          firstName: input.firstName ?? null,
          lastName: input.lastName ?? null,
          phone: input.phone ?? null,
          positionTitle: input.positionTitle ?? null,
        },
        create: {
          userId: input.userId,
          displayName: input.displayName,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          positionTitle: input.positionTitle,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "user.updated",
          entityType: "user",
          entityId: input.userId,
          changes: {
            emailBefore: existing.email,
            emailAfter: email,
            displayNameBefore: existing.profile?.displayName ?? null,
            displayNameAfter: input.displayName,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError("อีเมลนี้ถูกใช้งานโดยผู้ใช้อื่นแล้ว", {
        code: "DUPLICATE_EMAIL",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function countActiveSuperAdmins(
  db: Pick<Prisma.TransactionClient, "user"> = prisma,
): Promise<number> {
  return db.user.count({
    where: {
      status: "ACTIVE",
      roles: { some: { role: { code: SUPER_ADMIN_ROLE } } },
    },
  });
}

function hasSuperAdminCode(codes: readonly string[]): boolean {
  return codes.includes(SUPER_ADMIN_ROLE);
}

export async function setUserStatus(
  userId: string,
  status: "ACTIVE" | "INACTIVE",
  actor: ActorContext,
): Promise<void> {
  if (userId === actor.actorUserId && status === "INACTIVE") {
    throw new AppError("ไม่สามารถปิดการใช้งานบัญชีของตนเองได้", {
      code: "SELF_DEACTIVATION",
      httpStatus: 400,
    });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { roles: { include: { role: { select: { code: true } } } } },
  });

  if (!user) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  if (user.status === status) {
    return;
  }

  if (
    status === "INACTIVE" &&
    hasSuperAdminCode(user.roles.map((assignment) => assignment.role.code)) &&
    (await countActiveSuperAdmins()) <= 1
  ) {
    throw new AppError("ต้องมีผู้ดูแลระบบสูงสุดที่ใช้งานอยู่เสมอ", {
      code: "LAST_SUPER_ADMIN",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        status,
        sessionVersion: { increment: 1 },
        ...(status === "INACTIVE" ? { failedLoginAttempts: 0, lockedUntil: null } : {}),
      },
    });

    if (status === "INACTIVE") {
      await tx.passwordResetToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      });
    }

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: status === "ACTIVE" ? "user.activated" : "user.deactivated",
        entityType: "user",
        entityId: userId,
        changes: { before: user.status, after: status },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function assignRoles(input: AssignRolesInput, actor: ActorContext): Promise<void> {
  const target = await prisma.user.findUnique({
    where: { id: input.userId },
    include: { roles: { include: { role: true } } },
  });

  if (!target) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  const deduped = [
    ...new Map(input.assignments.map((assignment) => [assignment.roleId, assignment])).values(),
  ];

  const roleIds = deduped.map((assignment) => assignment.roleId);
  const roles = roleIds.length
    ? await prisma.role.findMany({ where: { id: { in: roleIds } } })
    : [];

  if (roles.length !== roleIds.length) {
    throw new AppError("บทบาทที่เลือกไม่ถูกต้อง", { code: "INVALID_ROLE", httpStatus: 400 });
  }

  const beforeCodes = target.roles.map((assignment) => assignment.role.code);
  const afterCodes = roles.map((role) => role.code);

  if (
    target.status === "ACTIVE" &&
    hasSuperAdminCode(beforeCodes) &&
    !hasSuperAdminCode(afterCodes) &&
    (await countActiveSuperAdmins()) <= 1
  ) {
    throw new AppError("ต้องมีผู้ดูแลระบบสูงสุดที่ใช้งานอยู่เสมอ", {
      code: "LAST_SUPER_ADMIN",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId: input.userId } });

    if (deduped.length > 0) {
      await tx.userRole.createMany({
        data: deduped.map((assignment) => ({
          userId: input.userId,
          roleId: assignment.roleId,
          scope: assignment.scope,
          assignedById: actor.actorUserId,
        })),
      });
    }

    // Force re-authentication so the new permissions take effect immediately.
    await tx.user.update({
      where: { id: input.userId },
      data: { sessionVersion: { increment: 1 } },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "user.roles_changed",
        entityType: "user",
        entityId: input.userId,
        changes: {
          rolesBefore: beforeCodes,
          rolesAfter: afterCodes,
          scopes: Object.fromEntries(
            deduped.map((assignment) => [assignment.roleId, assignment.scope]),
          ),
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function unlockUser(userId: string, actor: ActorContext): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });

  if (!user) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "user.unlocked",
        entityType: "user",
        entityId: userId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function forceSignOut(userId: string, actor: ActorContext): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });

  if (!user) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { sessionVersion: { increment: 1 } },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "user.sessions_revoked",
        entityType: "user",
        entityId: userId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function setPasswordByAdmin(
  userId: string,
  password: string,
  actor: ActorContext,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });

  if (!user) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  assertPassword(password, {
    username: user.username,
    email: user.email,
    displayName: user.profile?.displayName,
  });

  const passwordHash = await hashPassword(password);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        sessionVersion: { increment: 1 },
      },
    });

    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "auth.password.reset_by_admin",
        entityType: "user",
        entityId: userId,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function getAccessForUser(userId: string): Promise<UserAccess> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: userAccessInclude,
  });

  if (!user) {
    throw new AppError("ไม่พบผู้ใช้งานที่ระบุ", { code: "USER_NOT_FOUND", httpStatus: 404 });
  }

  return buildUserAccess(user);
}
