import { prisma } from "@/lib/db/prisma";
import type { ScopeContext } from "@/modules/organization/scope";
import { createDepartment } from "@/modules/organization/department-service";
import { createPersonnel } from "@/modules/organization/personnel-service";
import { createPosition } from "@/modules/organization/position-service";
import { createTeam } from "@/modules/organization/team-service";

export const ALL_SCOPE: ScopeContext = {
  scope: "ALL",
  personnelId: null,
  departmentIds: [],
  teamIds: [],
};

export const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

export const actorOf = (actorUserId: string) => ({
  actorUserId,
  ipAddress: "127.0.0.1",
  userAgent: "vitest",
});

let sequence = 0;
const next = (): number => (sequence += 1);

/** Removes every organization row (children first because history FKs restrict deletes). */
export async function clearOrganization(): Promise<void> {
  await prisma.teamMember.deleteMany();
  await prisma.personnelAssignment.deleteMany();
  await prisma.personnel.deleteMany();
  await prisma.team.deleteMany();
  await prisma.position.deleteMany();
  await prisma.department.updateMany({ data: { parentId: null } });
  await prisma.department.deleteMany();
}

export function makeDepartment(actorId: string, parentId?: string): Promise<string> {
  const n = next();
  return createDepartment(
    { code: `DEPT_${n}`, name: `หน่วยงาน ${n}`, parentId, sortOrder: n, isActive: true },
    actorOf(actorId),
    ALL_SCOPE,
  );
}

export function makePosition(actorId: string): Promise<string> {
  const n = next();
  return createPosition(
    { code: `POS_${n}`, name: `ตำแหน่ง ${n}`, level: 1, isActive: true },
    actorOf(actorId),
  );
}

export function makeTeam(actorId: string, departmentId: string): Promise<string> {
  const n = next();
  return createTeam(
    { departmentId, code: `TEAM_${n}`, name: `ทีม ${n}`, isActive: true },
    actorOf(actorId),
    ALL_SCOPE,
  );
}

export function makePersonnel(
  actorId: string,
  departmentId: string,
  options: { userId?: string; startDate?: Date; positionId?: string } = {},
): Promise<string> {
  const n = next();
  return createPersonnel(
    {
      employeeCode: `EMP-${n}`,
      firstName: `ชื่อ${n}`,
      lastName: "ทดสอบ",
      status: "ACTIVE",
      departmentId,
      positionId: options.positionId,
      userId: options.userId,
      startDate: options.startDate ?? day("2020-01-01"),
    },
    actorOf(actorId),
    ALL_SCOPE,
  );
}
