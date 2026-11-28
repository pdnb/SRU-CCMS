import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isExclusionError, isUniqueError } from "@/lib/db/errors";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { assertNotFuture, endsOnOrAfter, periodOverlapError } from "@/modules/organization/periods";
import { AppError } from "@/lib/errors/app-error";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";
import { scopePersonnelWhere, type ScopeContext } from "@/modules/organization/scope";
import {
  assertCanManageDepartment,
  assertCanManagePersonnel,
  assertOrganizationWide,
  assertPersonnelInScope,
} from "@/modules/organization/scope-service";
import type {
  PersonnelAssignInput,
  PersonnelCreateInput,
  PersonnelListQuery,
  PersonnelUpdateInput,
} from "@/modules/organization/schemas";

function dayBefore(date: Date): Date {
  return new Date(date.getTime() - 24 * 60 * 60 * 1000);
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface PersonnelListRow {
  id: string;
  employeeCode: string;
  displayName: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  status: "ACTIVE" | "INACTIVE" | "RETIRED";
  departmentName: string | null;
  positionName: string | null;
  teamNames: string[];
  username: string | null;
}

export interface PersonnelListResult {
  rows: PersonnelListRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function buildWhere(scope: ScopeContext, query: PersonnelListQuery): Prisma.PersonnelWhereInput {
  const filters: Prisma.PersonnelWhereInput[] = [scopePersonnelWhere(scope)];

  if (query.status !== "ALL") {
    filters.push({ status: query.status });
  }

  if (query.departmentId) {
    filters.push({
      assignments: { some: { endDate: null, departmentId: query.departmentId } },
    });
  }

  if (query.teamId) {
    filters.push({
      teamMemberships: { some: { endDate: null, teamId: query.teamId } },
    });
  }

  if (query.q) {
    filters.push({
      OR: [
        { employeeCode: { contains: query.q, mode: "insensitive" } },
        { firstName: { contains: query.q, mode: "insensitive" } },
        { lastName: { contains: query.q, mode: "insensitive" } },
        { displayName: { contains: query.q, mode: "insensitive" } },
        { email: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }

  return { AND: filters };
}

export async function listPersonnel(
  scope: ScopeContext,
  query: PersonnelListQuery,
): Promise<PersonnelListResult> {
  const where = buildWhere(scope, query);

  const [rows, total] = await Promise.all([
    prisma.personnel.findMany({
      where,
      orderBy: query.sort === "code" ? { employeeCode: query.order } : { displayName: query.order },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        assignments: {
          where: { endDate: null },
          take: 1,
          include: {
            department: { select: { name: true } },
            position: { select: { name: true } },
          },
        },
        teamMemberships: {
          where: { endDate: null },
          include: { team: { select: { name: true } } },
        },
        user: { select: { username: true } },
      },
    }),
    prisma.personnel.count({ where }),
  ]);

  return {
    rows: rows.map((person) => ({
      id: person.id,
      employeeCode: person.employeeCode,
      displayName: person.displayName,
      firstName: person.firstName,
      lastName: person.lastName,
      email: person.email,
      phone: person.phone,
      status: person.status,
      departmentName: person.assignments[0]?.department.name ?? null,
      positionName: person.assignments[0]?.position?.name ?? null,
      teamNames: person.teamMemberships.map((membership) => membership.team.name),
      username: person.user?.username ?? null,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

/** Users that can be mapped to a personnel record (not linked, or the current link). */
export async function listLinkableUsers(currentUserId?: string | null) {
  const users = await prisma.user.findMany({
    where: currentUserId
      ? { OR: [{ personnel: null }, { id: currentUserId }] }
      : { personnel: null },
    orderBy: { username: "asc" },
    select: {
      id: true,
      username: true,
      email: true,
      profile: { select: { displayName: true } },
    },
  });

  return users.map((user) => ({
    id: user.id,
    label: `${user.profile?.displayName ?? user.username ?? user.email ?? user.id}${
      user.username ? ` (@${user.username})` : ""
    }`,
  }));
}

export async function getPersonnelDetail(personnelId: string, scope: ScopeContext) {
  const personnel = await prisma.personnel.findUnique({
    where: { id: personnelId },
    include: {
      assignments: {
        orderBy: { startDate: "desc" },
        include: {
          department: { select: { id: true, code: true, name: true } },
          position: { select: { id: true, name: true } },
        },
      },
      teamMemberships: {
        orderBy: { startDate: "desc" },
        include: { team: { select: { id: true, code: true, name: true } } },
      },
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
  });

  if (!personnel) {
    throw new AppError("ไม่พบข้อมูลบุคลากรที่ระบุ", {
      code: "PERSONNEL_NOT_FOUND",
      httpStatus: 404,
    });
  }

  await assertPersonnelInScope(scope, personnelId);

  return personnel;
}

/** Loads the target unit/position of a new assignment and rejects inactive ones. */
async function assertAssignableTargets(
  departmentId: string,
  positionId: string | undefined,
): Promise<void> {
  const department = await prisma.department.findUnique({ where: { id: departmentId } });
  if (!department) {
    throw new AppError("ไม่พบหน่วยงานที่เลือก", { code: "DEPARTMENT_NOT_FOUND", httpStatus: 400 });
  }
  if (!department.isActive) {
    throw new AppError("หน่วยงานที่เลือกถูกปิดใช้งานแล้ว", {
      code: "DEPARTMENT_INACTIVE",
      httpStatus: 400,
    });
  }

  if (!positionId) return;

  const position = await prisma.position.findUnique({ where: { id: positionId } });
  if (!position) {
    throw new AppError("ไม่พบตำแหน่งที่เลือก", { code: "POSITION_NOT_FOUND", httpStatus: 400 });
  }
  if (!position.isActive) {
    throw new AppError("ตำแหน่งที่เลือกถูกปิดใช้งานแล้ว", {
      code: "POSITION_INACTIVE",
      httpStatus: 400,
    });
  }
}

async function validateUserLink(userId: string | undefined, personnelId?: string): Promise<void> {
  if (!userId) return;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) {
    throw new AppError("ไม่พบบัญชีผู้ใช้ที่เลือก", { code: "USER_NOT_FOUND", httpStatus: 400 });
  }

  const linked = await prisma.personnel.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (linked && linked.id !== personnelId) {
    throw new AppError("บัญชีผู้ใช้นี้ถูกเชื่อมกับบุคลากรคนอื่นแล้ว", {
      code: "USER_ALREADY_LINKED",
      httpStatus: 409,
    });
  }
}

export async function createPersonnel(
  input: PersonnelCreateInput,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<string> {
  assertCanManageDepartment(scope, input.departmentId);
  if (input.userId) {
    assertOrganizationWide(scope, "การเชื่อมบัญชีผู้ใช้ต้องใช้ขอบเขตข้อมูลทั้งระบบ");
  }

  const startDate = input.startDate ?? todayInBangkok();
  assertNotFuture(startDate);

  await assertAssignableTargets(input.departmentId, input.positionId);
  await validateUserLink(input.userId);

  const duplicateCode = await prisma.personnel.findUnique({
    where: { employeeCode: input.employeeCode },
    select: { id: true },
  });
  if (duplicateCode) {
    throw new AppError("รหัสบุคลากรนี้ถูกใช้งานแล้ว", {
      code: "DUPLICATE_EMPLOYEE_CODE",
      httpStatus: 409,
    });
  }

  if (input.email) {
    const duplicateEmail = await prisma.personnel.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (duplicateEmail) {
      throw new AppError("อีเมลนี้ถูกใช้งานโดยบุคลากรคนอื่นแล้ว", {
        code: "DUPLICATE_PERSONNEL_EMAIL",
        httpStatus: 409,
      });
    }
  }

  const displayName = input.displayName?.trim() || `${input.firstName} ${input.lastName}`.trim();

  try {
    const personnel = await prisma.$transaction(async (tx) => {
      const created = await tx.personnel.create({
        data: {
          employeeCode: input.employeeCode,
          userId: input.userId,
          firstName: input.firstName,
          lastName: input.lastName,
          displayName,
          email: input.email,
          phone: input.phone,
          status: "ACTIVE",
          hiredAt: input.hiredAt ?? startDate,
          assignments: {
            create: {
              departmentId: input.departmentId,
              positionId: input.positionId,
              startDate,
            },
          },
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.personnel.created",
          entityType: "personnel",
          entityId: created.id,
          changes: {
            employeeCode: created.employeeCode,
            displayName: created.displayName,
            departmentId: input.departmentId,
            positionId: input.positionId ?? null,
            userId: input.userId ?? null,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    return personnel.id;
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสบุคลากรหรืออีเมลนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_PERSONNEL",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function updatePersonnel(
  input: PersonnelUpdateInput,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const existing = await prisma.personnel.findUnique({ where: { id: input.personnelId } });
  if (!existing) {
    throw new AppError("ไม่พบข้อมูลบุคลากรที่ระบุ", {
      code: "PERSONNEL_NOT_FOUND",
      httpStatus: 404,
    });
  }

  await assertCanManagePersonnel(scope, input.personnelId);

  if (input.email && input.email !== existing.email) {
    const duplicate = await prisma.personnel.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError("อีเมลนี้ถูกใช้งานโดยบุคลากรคนอื่นแล้ว", {
        code: "DUPLICATE_PERSONNEL_EMAIL",
        httpStatus: 409,
      });
    }
  }

  const displayName = input.displayName?.trim() || `${input.firstName} ${input.lastName}`.trim();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.personnel.update({
        where: { id: input.personnelId },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          displayName,
          email: input.email ?? null,
          phone: input.phone ?? null,
          hiredAt: input.hiredAt ?? existing.hiredAt,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.personnel.updated",
          entityType: "personnel",
          entityId: input.personnelId,
          changes: {
            before: {
              displayName: existing.displayName,
              email: existing.email,
              phone: existing.phone,
            },
            after: { displayName, email: input.email ?? null, phone: input.phone ?? null },
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("อีเมลนี้ถูกใช้งานโดยบุคลากรคนอื่นแล้ว", {
        code: "DUPLICATE_PERSONNEL_EMAIL",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function setPersonnelStatus(
  personnelId: string,
  status: "ACTIVE" | "INACTIVE" | "RETIRED",
  endedAt: Date | undefined,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const personnel = await prisma.personnel.findUnique({
    where: { id: personnelId },
    include: {
      assignments: { where: { endDate: null } },
      teamMemberships: { where: { endDate: null } },
    },
  });

  if (!personnel) {
    throw new AppError("ไม่พบข้อมูลบุคลากรที่ระบุ", {
      code: "PERSONNEL_NOT_FOUND",
      httpStatus: 404,
    });
  }

  await assertCanManagePersonnel(scope, personnelId);

  if (status === "ACTIVE") {
    await prisma.$transaction(async (tx) => {
      await tx.personnel.update({
        where: { id: personnelId },
        data: { status: "ACTIVE", endedAt: null },
      });
      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.personnel.activated",
          entityType: "personnel",
          entityId: personnelId,
          changes: { before: personnel.status, after: "ACTIVE" },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });
    return;
  }

  const endedOn = endedAt ?? todayInBangkok();
  assertNotFuture(endedOn);

  if (personnel.hiredAt && endedOn < personnel.hiredAt) {
    throw new AppError("วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มงาน", {
      code: "INVALID_DATE_RANGE",
      httpStatus: 400,
    });
  }

  for (const assignment of personnel.assignments) {
    if (assignment.startDate > endedOn) {
      throw new AppError("วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มดำรงตำแหน่งปัจจุบัน", {
        code: "INVALID_DATE_RANGE",
        httpStatus: 400,
      });
    }
  }

  for (const membership of personnel.teamMemberships) {
    if (membership.startDate > endedOn) {
      throw new AppError("วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มเป็นสมาชิกทีม", {
        code: "INVALID_DATE_RANGE",
        httpStatus: 400,
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.personnelAssignment.updateMany({
      where: { personnelId, endDate: null },
      data: { endDate: endedOn },
    });
    await tx.teamMember.updateMany({
      where: { personnelId, endDate: null },
      data: { endDate: endedOn },
    });
    await tx.personnel.update({
      where: { id: personnelId },
      data: { status, endedAt: endedOn },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "organization.personnel.status_changed",
        entityType: "personnel",
        entityId: personnelId,
        changes: {
          before: personnel.status,
          after: status,
          endedAt: isoDay(endedOn),
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function assignPersonnel(
  input: PersonnelAssignInput,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const personnel = await prisma.personnel.findUnique({
    where: { id: input.personnelId },
    include: { assignments: { where: { endDate: null }, take: 1 } },
  });

  if (!personnel) {
    throw new AppError("ไม่พบข้อมูลบุคลากรที่ระบุ", {
      code: "PERSONNEL_NOT_FOUND",
      httpStatus: 404,
    });
  }

  if (personnel.status !== "ACTIVE") {
    throw new AppError("ไม่สามารถมอบหมายงานให้บุคลากรที่ไม่ได้อยู่ในสถานะปฏิบัติงานได้", {
      code: "PERSONNEL_INACTIVE",
      httpStatus: 400,
    });
  }

  await assertCanManagePersonnel(scope, input.personnelId);
  assertCanManageDepartment(scope, input.departmentId);

  const startDate = input.startDate ?? todayInBangkok();
  assertNotFuture(startDate);
  await assertAssignableTargets(input.departmentId, input.positionId);

  const current = personnel.assignments[0];

  if (current && startDate <= current.startDate) {
    throw new AppError("วันที่เริ่มต้นใหม่ต้องหลังวันที่เริ่มดำรงตำแหน่งปัจจุบัน", {
      code: "INVALID_DATE_RANGE",
      httpStatus: 400,
    });
  }

  if (!current) {
    const overlapping = await prisma.personnelAssignment.count({
      where: { personnelId: input.personnelId, ...endsOnOrAfter(startDate) },
    });
    if (overlapping > 0) throw periodOverlapError();
  }

  const write = prisma.$transaction(async (tx) => {
    if (current) {
      await tx.personnelAssignment.update({
        where: { id: current.id },
        data: { endDate: dayBefore(startDate) },
      });
    }

    const assignment = await tx.personnelAssignment.create({
      data: {
        personnelId: input.personnelId,
        departmentId: input.departmentId,
        positionId: input.positionId,
        startDate,
        note: input.note,
      },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "organization.personnel.assigned",
        entityType: "personnel_assignment",
        entityId: assignment.id,
        changes: {
          personnelId: input.personnelId,
          departmentId: input.departmentId,
          positionId: input.positionId ?? null,
          startDate: isoDay(startDate),
          previousAssignmentId: current?.id ?? null,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });

  try {
    await write;
  } catch (error) {
    if (isExclusionError(error)) throw periodOverlapError();
    throw error;
  }
}

export async function linkPersonnelUser(
  personnelId: string,
  userId: string | undefined,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const personnel = await prisma.personnel.findUnique({ where: { id: personnelId } });
  if (!personnel) {
    throw new AppError("ไม่พบข้อมูลบุคลากรที่ระบุ", {
      code: "PERSONNEL_NOT_FOUND",
      httpStatus: 404,
    });
  }

  assertOrganizationWide(scope, "การเชื่อมบัญชีผู้ใช้ต้องใช้ขอบเขตข้อมูลทั้งระบบ");
  await validateUserLink(userId, personnelId);

  await prisma.$transaction(async (tx) => {
    await tx.personnel.update({
      where: { id: personnelId },
      data: { userId: userId ?? null },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "organization.personnel.user_linked",
        entityType: "personnel",
        entityId: personnelId,
        changes: { before: personnel.userId, after: userId ?? null },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}
