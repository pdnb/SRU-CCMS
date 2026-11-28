import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isUniqueError } from "@/lib/db/errors";
import { scopePersonnelWhere, type ScopeContext } from "@/modules/organization/scope";
import { AppError } from "@/lib/errors/app-error";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";
import type { PositionCreateInput, PositionListQuery } from "@/modules/organization/schemas";

export async function queryPositions(query: PositionListQuery) {
  const where: Prisma.PositionWhereInput = {
    ...(query.status === "ALL" ? {} : { isActive: query.status === "ACTIVE" }),
    ...(query.q
      ? {
          OR: [
            { code: { contains: query.q, mode: "insensitive" } },
            { name: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [positions, total] = await Promise.all([
    prisma.position.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { code: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: { _count: { select: { assignments: true } } },
    }),
    prisma.position.count({ where }),
  ]);

  return {
    rows: positions.map((position) => ({
      id: position.id,
      code: position.code,
      name: position.name,
      level: position.level,
      description: position.description,
      isActive: position.isActive,
      assignmentCount: position._count.assignments,
    })),
    total,
    page: query.page,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function listPositionOptions() {
  return prisma.position.findMany({
    where: { isActive: true },
    orderBy: [{ level: "asc" }, { name: "asc" }],
    select: { id: true, code: true, name: true },
  });
}

/** Assignment history is limited to the people the caller's data scope may see. */
export async function getPositionDetail(positionId: string, scope: ScopeContext) {
  const position = await prisma.position.findUnique({
    where: { id: positionId },
    include: {
      assignments: {
        where: { personnel: scopePersonnelWhere(scope) },
        orderBy: { startDate: "desc" },
        include: {
          personnel: { select: { id: true, displayName: true, employeeCode: true, status: true } },
          department: { select: { name: true } },
        },
      },
    },
  });

  if (!position) {
    throw new AppError("ไม่พบตำแหน่งที่ระบุ", { code: "POSITION_NOT_FOUND", httpStatus: 404 });
  }

  return position;
}

export async function createPosition(
  input: PositionCreateInput,
  actor: ActorContext,
): Promise<string> {
  const existing = await prisma.position.findUnique({ where: { code: input.code } });
  if (existing) {
    throw new AppError("รหัสตำแหน่งนี้ถูกใช้งานแล้ว", {
      code: "DUPLICATE_POSITION_CODE",
      httpStatus: 409,
    });
  }

  try {
    const position = await prisma.$transaction(async (tx) => {
      const created = await tx.position.create({
        data: {
          code: input.code,
          name: input.name,
          level: input.level,
          description: input.description,
          isActive: input.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.position.created",
          entityType: "position",
          entityId: created.id,
          changes: { code: created.code, name: created.name, level: created.level },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    return position.id;
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสตำแหน่งนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_POSITION_CODE",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function updatePosition(
  positionId: string,
  input: PositionCreateInput,
  actor: ActorContext,
): Promise<void> {
  const existing = await prisma.position.findUnique({ where: { id: positionId } });
  if (!existing) {
    throw new AppError("ไม่พบตำแหน่งที่ระบุ", { code: "POSITION_NOT_FOUND", httpStatus: 404 });
  }

  if (input.code !== existing.code) {
    const duplicate = await prisma.position.findUnique({ where: { code: input.code } });
    if (duplicate) {
      throw new AppError("รหัสตำแหน่งนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_POSITION_CODE",
        httpStatus: 409,
      });
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.position.update({
        where: { id: positionId },
        data: {
          code: input.code,
          name: input.name,
          level: input.level,
          description: input.description ?? null,
          isActive: input.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.position.updated",
          entityType: "position",
          entityId: positionId,
          changes: {
            before: { code: existing.code, name: existing.name, isActive: existing.isActive },
            after: { code: input.code, name: input.name, isActive: input.isActive },
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสตำแหน่งนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_POSITION_CODE",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function deletePosition(positionId: string, actor: ActorContext): Promise<void> {
  const position = await prisma.position.findUnique({
    where: { id: positionId },
    include: { _count: { select: { assignments: true } } },
  });

  if (!position) {
    throw new AppError("ไม่พบตำแหน่งที่ระบุ", { code: "POSITION_NOT_FOUND", httpStatus: 404 });
  }

  if (position._count.assignments > 0) {
    throw new AppError("ไม่สามารถลบตำแหน่งที่มีประวัติการดำรงตำแหน่งได้", {
      code: "POSITION_IN_USE",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.position.delete({ where: { id: positionId } });
    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "organization.position.deleted",
        entityType: "position",
        entityId: positionId,
        changes: { code: position.code, name: position.name },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}
