import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { scopeFor, visibleTaskWhere, type WorkContext } from "@/modules/work-management/access";
import { listProjectOptions } from "@/modules/work-management/project-service";

const NOTHING = { id: { in: [] as string[] } };

/**
 * Choices for the task forms, limited to what the service would accept. The
 * services still validate every submitted value.
 */
export async function listTaskFormOptions(
  context: WorkContext,
  unitPermission: "work.tasks.create" | "work.tasks.update" = "work.tasks.create",
) {
  const unitScope = scopeFor(context, unitPermission);
  const assignScope = scopeFor(context, "work.tasks.assign");
  const departmentIds = [...context.departmentIds];
  const ledTeamIds = [...context.ledTeamIds];

  const teamWhere: Prisma.TeamWhereInput =
    unitScope === "ALL"
      ? {}
      : unitScope === "DEPARTMENT"
        ? { departmentId: { in: departmentIds } }
        : unitScope === "TEAM"
          ? { id: { in: ledTeamIds } }
          : NOTHING;

  const departmentWhere: Prisma.DepartmentWhereInput =
    unitScope === "ALL"
      ? {}
      : unitScope === "DEPARTMENT"
        ? { id: { in: departmentIds } }
        : unitScope === "TEAM"
          ? { teams: { some: { id: { in: ledTeamIds } } } }
          : NOTHING;

  const memberOf = (where: Prisma.TeamWhereInput): Prisma.PersonnelWhereInput => ({
    teamMemberships: { some: { endDate: null, team: where } },
  });

  const peopleWhere: Prisma.PersonnelWhereInput =
    assignScope === "ALL"
      ? {}
      : assignScope === "DEPARTMENT"
        ? {
            OR: [
              { assignments: { some: { endDate: null, departmentId: { in: departmentIds } } } },
              memberOf({ departmentId: { in: departmentIds } }),
            ],
          }
        : assignScope === "TEAM"
          ? memberOf({ id: { in: ledTeamIds } })
          : NOTHING;

  const [departments, teams, people, workflows, projects] = await Promise.all([
    prisma.department.findMany({
      where: { AND: [departmentWhere, { isActive: true }] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    prisma.team.findMany({
      where: { AND: [teamWhere, { isActive: true }] },
      orderBy: { name: "asc" },
      select: { id: true, name: true, departmentId: true, department: { select: { name: true } } },
    }),
    prisma.personnel.findMany({
      where: { AND: [peopleWhere, { status: "ACTIVE" }] },
      orderBy: { displayName: "asc" },
      select: { id: true, displayName: true, employeeCode: true, userId: true },
    }),
    prisma.approvalWorkflow.findMany({
      where: { isActive: true, steps: { some: {} } },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      select: { id: true, name: true, isDefault: true },
    }),
    listProjectOptions(context),
  ]);

  return { departments, teams, people, workflows, projects };
}

/** Visible tasks that could be set as predecessors of `taskId`. */
export function listDependencyCandidates(taskId: string, context: WorkContext) {
  return prisma.task.findMany({
    where: {
      AND: [
        visibleTaskWhere(context),
        { id: { not: taskId }, status: { not: "CANCELLED" } },
        { dependents: { none: { taskId } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, taskNo: true, title: true },
  });
}

/** Choices for the work plan and project forms. */
export async function listPlanningFormOptions(
  context: WorkContext,
  permission: "work.plans.manage" | "work.projects.manage",
) {
  const scope = scopeFor(context, permission);
  const departmentIds = [...context.departmentIds];
  const departmentWhere: Prisma.DepartmentWhereInput =
    scope === "ALL" ? {} : scope === "DEPARTMENT" ? { id: { in: departmentIds } } : NOTHING;
  const managerWhere: Prisma.PersonnelWhereInput =
    scope === "ALL"
      ? {}
      : scope === "DEPARTMENT"
        ? { assignments: { some: { endDate: null, departmentId: { in: departmentIds } } } }
        : NOTHING;

  const [departments, fiscalYears, managers] = await Promise.all([
    prisma.department.findMany({
      where: { AND: [departmentWhere, { isActive: true }] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    prisma.fiscalYear.findMany({
      where: { isClosed: false },
      orderBy: { year: "desc" },
      select: { id: true, year: true, isCurrent: true },
    }),
    prisma.personnel.findMany({
      where: { AND: [managerWhere, { status: "ACTIVE" }] },
      orderBy: { displayName: "asc" },
      select: { id: true, displayName: true },
    }),
  ]);

  return { departments, fiscalYears, managers };
}
