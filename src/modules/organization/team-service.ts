import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { isExclusionError, isUniqueError } from "@/lib/db/errors";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { assertNotFuture, endsOnOrAfter, periodOverlapError } from "@/modules/organization/periods";
import { AppError } from "@/lib/errors/app-error";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  canManageTeamMembers,
  isTeamInScope,
  scopePersonnelWhere,
  scopeTeamWhere,
  type ScopeContext,
} from "@/modules/organization/scope";
import { assertCanManageDepartment, outOfScope } from "@/modules/organization/scope-service";
import type {
  AddTeamMemberInput,
  TeamCreateInput,
  TeamListQuery,
} from "@/modules/organization/schemas";

export interface TeamListRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  departmentId: string;
  departmentName: string;
  isActive: boolean;
  memberCount: number;
  leaderName: string | null;
}

export async function queryTeams(scope: ScopeContext, query: TeamListQuery) {
  const filters: Prisma.TeamWhereInput[] = [scopeTeamWhere(scope)];

  if (query.status !== "ALL") filters.push({ isActive: query.status === "ACTIVE" });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.q) {
    filters.push({
      OR: [
        { code: { contains: query.q, mode: "insensitive" } },
        { name: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.TeamWhereInput = { AND: filters };
  const primaryOrder: Prisma.TeamOrderByWithRelationInput =
    query.sort === "department"
      ? { department: { name: query.order } }
      : { [query.sort]: query.order };

  const [teams, total] = await Promise.all([
    prisma.team.findMany({
      where,
      orderBy: [primaryOrder, { code: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        department: { select: { id: true, name: true } },
        members: {
          where: { endDate: null },
          select: { role: true, personnel: { select: { displayName: true } } },
        },
      },
    }),
    prisma.team.count({ where }),
  ]);

  const rows: TeamListRow[] = teams.map((team) => ({
    id: team.id,
    code: team.code,
    name: team.name,
    description: team.description,
    departmentId: team.departmentId,
    departmentName: team.department.name,
    isActive: team.isActive,
    memberCount: team.members.length,
    leaderName:
      team.members.find((member) => member.role === "LEADER")?.personnel.displayName ?? null,
  }));

  return {
    rows,
    total,
    page: query.page,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function listTeamOptions(scope: ScopeContext) {
  return prisma.team.findMany({
    where: scopeTeamWhere(scope),
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true, departmentId: true },
  });
}

/**
 * Who the scope may add to a team. A team leader may also recruit people who
 * currently work in the team's own department, even before they share a team.
 */
function teamRecruitWhere(scope: ScopeContext, departmentId: string): Prisma.PersonnelWhereInput {
  if (scope.scope !== "TEAM") return scopePersonnelWhere(scope);

  return {
    OR: [scopePersonnelWhere(scope), { assignments: { some: { endDate: null, departmentId } } }],
  };
}

function assertCanManageMembers(
  scope: ScopeContext,
  team: { id: string; departmentId: string },
): void {
  if (!canManageTeamMembers(scope, team.departmentId, team.id)) {
    throw outOfScope("คุณไม่มีสิทธิ์จัดการสมาชิกของทีมนี้");
  }
}

export async function listTeamMemberCandidates(teamId: string, scope: ScopeContext) {
  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team) {
    throw new AppError("ไม่พบทีมงานที่ระบุ", { code: "TEAM_NOT_FOUND", httpStatus: 404 });
  }

  assertCanManageMembers(scope, team);

  return prisma.personnel.findMany({
    where: {
      AND: [
        teamRecruitWhere(scope, team.departmentId),
        { status: "ACTIVE" },
        { teamMemberships: { none: { teamId, endDate: null } } },
      ],
    },
    orderBy: { displayName: "asc" },
    select: { id: true, employeeCode: true, displayName: true },
  });
}

async function assertActiveDepartment(departmentId: string): Promise<void> {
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
}

export async function getTeamDetail(teamId: string, scope: ScopeContext) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: {
      department: { select: { id: true, code: true, name: true } },
      members: {
        orderBy: [{ endDate: "asc" }, { startDate: "desc" }],
        include: {
          personnel: {
            select: {
              id: true,
              employeeCode: true,
              displayName: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!team) {
    throw new AppError("ไม่พบทีมงานที่ระบุ", { code: "TEAM_NOT_FOUND", httpStatus: 404 });
  }

  if (!isTeamInScope(scope, team.departmentId, team.id)) {
    throw new AppError("คุณไม่มีสิทธิ์เข้าถึงทีมงานนี้", { code: "OUT_OF_SCOPE", httpStatus: 403 });
  }

  return team;
}

export async function createTeam(
  input: TeamCreateInput,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<string> {
  assertCanManageDepartment(scope, input.departmentId);
  await assertActiveDepartment(input.departmentId);

  const duplicate = await prisma.team.findUnique({ where: { code: input.code } });
  if (duplicate) {
    throw new AppError("รหัสทีมงานนี้ถูกใช้งานแล้ว", {
      code: "DUPLICATE_TEAM_CODE",
      httpStatus: 409,
    });
  }

  try {
    const team = await prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: {
          departmentId: input.departmentId,
          code: input.code,
          name: input.name,
          description: input.description,
          isActive: input.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.team.created",
          entityType: "team",
          entityId: created.id,
          changes: {
            code: created.code,
            name: created.name,
            departmentId: created.departmentId,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    return team.id;
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสทีมงานนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_TEAM_CODE",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function updateTeam(
  teamId: string,
  input: TeamCreateInput,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const existing = await prisma.team.findUnique({
    where: { id: teamId },
    include: { _count: { select: { members: { where: { endDate: null } } } } },
  });
  if (!existing) {
    throw new AppError("ไม่พบทีมงานที่ระบุ", { code: "TEAM_NOT_FOUND", httpStatus: 404 });
  }

  assertCanManageDepartment(scope, existing.departmentId);
  assertCanManageDepartment(scope, input.departmentId);

  const isMoving = input.departmentId !== existing.departmentId;
  const isReactivating = input.isActive && !existing.isActive;
  if (isMoving || isReactivating) {
    await assertActiveDepartment(input.departmentId);
  }

  if (!input.isActive && existing._count.members > 0) {
    throw new AppError("กรุณาถอดสมาชิกปัจจุบันออกก่อนปิดใช้งานทีม", {
      code: "TEAM_HAS_MEMBERS",
      httpStatus: 400,
    });
  }

  if (input.code !== existing.code) {
    const duplicate = await prisma.team.findUnique({ where: { code: input.code } });
    if (duplicate) {
      throw new AppError("รหัสทีมงานนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_TEAM_CODE",
        httpStatus: 409,
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.team.update({
      where: { id: teamId },
      data: {
        departmentId: input.departmentId,
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        isActive: input.isActive,
      },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "organization.team.updated",
        entityType: "team",
        entityId: teamId,
        changes: {
          before: {
            code: existing.code,
            name: existing.name,
            departmentId: existing.departmentId,
          },
          after: { code: input.code, name: input.name, departmentId: input.departmentId },
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function deleteTeam(
  teamId: string,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: { _count: { select: { members: true } } },
  });

  if (!team) {
    throw new AppError("ไม่พบทีมงานที่ระบุ", { code: "TEAM_NOT_FOUND", httpStatus: 404 });
  }

  assertCanManageDepartment(scope, team.departmentId);

  if (team._count.members > 0) {
    throw new AppError("ไม่สามารถลบทีมที่มีประวัติสมาชิกได้ (ให้ปิดใช้งานแทน)", {
      code: "TEAM_HAS_MEMBERS",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.team.delete({ where: { id: teamId } });
    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "organization.team.deleted",
        entityType: "team",
        entityId: teamId,
        changes: { code: team.code, name: team.name },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function addTeamMember(
  input: AddTeamMemberInput,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const team = await prisma.team.findUnique({ where: { id: input.teamId } });
  if (!team) {
    throw new AppError("ไม่พบทีมงานที่ระบุ", { code: "TEAM_NOT_FOUND", httpStatus: 404 });
  }

  assertCanManageMembers(scope, team);

  if (!team.isActive) {
    throw new AppError("ทีมนี้ถูกปิดใช้งานแล้ว", { code: "TEAM_INACTIVE", httpStatus: 400 });
  }

  const startDate = input.startDate ?? todayInBangkok();
  assertNotFuture(startDate);

  if (scope.scope !== "ALL") {
    const recruitable = await prisma.personnel.count({
      where: { AND: [{ id: input.personnelId }, teamRecruitWhere(scope, team.departmentId)] },
    });
    if (recruitable === 0) {
      throw outOfScope("คุณไม่มีสิทธิ์เพิ่มบุคลากรรายนี้เข้าทีม");
    }
  }

  const personnel = await prisma.personnel.findUnique({ where: { id: input.personnelId } });
  if (!personnel) {
    throw new AppError("ไม่พบข้อมูลบุคลากรที่เลือก", { code: "PERSONNEL_NOT_FOUND", httpStatus: 400 });
  }

  if (personnel.status !== "ACTIVE") {
    throw new AppError("ไม่สามารถเพิ่มบุคลากรที่ไม่ได้อยู่ในสถานะปฏิบัติงานได้", {
      code: "PERSONNEL_INACTIVE",
      httpStatus: 400,
    });
  }

  const openMembership = await prisma.teamMember.findFirst({
    where: { teamId: input.teamId, personnelId: input.personnelId, endDate: null },
  });

  if (openMembership) {
    throw new AppError("บุคลากรนี้เป็นสมาชิกทีมอยู่แล้ว", {
      code: "ALREADY_TEAM_MEMBER",
      httpStatus: 409,
    });
  }

  if (input.role === "LEADER") {
    const currentLeader = await prisma.teamMember.findFirst({
      where: { teamId: input.teamId, role: "LEADER", endDate: null },
    });

    if (currentLeader) {
      throw new AppError("ทีมนี้มีหัวหน้าทีมอยู่แล้ว กรุณาถอดหัวหน้าทีมคนเดิมก่อน", {
        code: "TEAM_LEADER_EXISTS",
        httpStatus: 409,
      });
    }
  }

  const overlapping = await prisma.teamMember.count({
    where: {
      teamId: input.teamId,
      ...endsOnOrAfter(startDate),
      OR: [
        { personnelId: input.personnelId },
        ...(input.role === "LEADER" ? [{ role: "LEADER" as const }] : []),
      ],
    },
  });
  if (overlapping > 0) throw periodOverlapError();

  try {
    await prisma.$transaction(async (tx) => {
      const member = await tx.teamMember.create({
        data: {
          teamId: input.teamId,
          personnelId: input.personnelId,
          role: input.role,
          startDate,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.team.member_added",
          entityType: "team_member",
          entityId: member.id,
          changes: {
            teamId: input.teamId,
            personnelId: input.personnelId,
            role: input.role,
            startDate: startDate.toISOString().slice(0, 10),
          },
          metadata: input.note ? { note: input.note } : undefined,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });
  } catch (error) {
    if (isExclusionError(error)) throw periodOverlapError();
    if (isUniqueError(error)) {
      throw new AppError("ไม่สามารถเพิ่มสมาชิกได้ เนื่องจากมีข้อมูลที่ขัดแย้งอยู่", {
        code: "TEAM_MEMBER_CONFLICT",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function endTeamMember(
  memberId: string,
  endDate: Date | undefined,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const member = await prisma.teamMember.findUnique({
    where: { id: memberId },
    include: { team: { select: { id: true, departmentId: true } } },
  });

  if (!member) {
    throw new AppError("ไม่พบสมาชิกทีมที่ระบุ", { code: "TEAM_MEMBER_NOT_FOUND", httpStatus: 404 });
  }

  assertCanManageMembers(scope, member.team);

  if (member.endDate) {
    throw new AppError("สมาชิกนี้ถูกถอดออกจากทีมแล้ว", {
      code: "TEAM_MEMBER_ENDED",
      httpStatus: 400,
    });
  }

  const endedOn = endDate ?? todayInBangkok();
  assertNotFuture(endedOn);

  if (endedOn < member.startDate) {
    throw new AppError("วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม", {
      code: "INVALID_DATE_RANGE",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.teamMember.update({
      where: { id: memberId },
      data: { endDate: endedOn },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "organization.team.member_ended",
        entityType: "team_member",
        entityId: memberId,
        changes: {
          teamId: member.teamId,
          personnelId: member.personnelId,
          endDate: endedOn.toISOString().slice(0, 10),
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}
