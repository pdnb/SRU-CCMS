import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { ProjectStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { isUniqueError } from "@/lib/db/errors";
import { todayInBangkok } from "@/lib/datetime/date-only";
import type { ActorContext } from "@/modules/identity/user-service";
import { visibleTaskWhere, type WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  invalid,
  missing,
  outOfScope,
  requireCan,
} from "@/modules/work-management/errors";
import {
  canManageUnitRecords,
  canViewUnitRecords,
  OPEN_PROJECT_STATUSES,
  OPEN_WORK_PLAN_STATUSES,
  PROJECT_TRANSITIONS,
  rollupProgress,
} from "@/modules/work-management/planning-rules";
import {
  assertActiveDepartment,
  listRecordActivity,
  unitRecordWhere,
  writeRecordAudit,
} from "@/modules/work-management/planning-shared";
import type { ProjectInput, ProjectListQuery } from "@/modules/work-management/schemas";
import { CLOSED_TASK_STATUSES } from "@/modules/work-management/task-lifecycle";
import { listInclude, toListRow } from "@/modules/work-management/task-query-service";
import type { Tx } from "@/modules/work-management/task-transaction";

const projectNotFound = () => missing("PROJECT_NOT_FOUND", "ไม่พบโครงการที่ระบุ");
const duplicateCode = () => conflict("DUPLICATE_PROJECT_CODE", "รหัสโครงการนี้ถูกใช้งานแล้ว");

function assertManages(context: WorkContext, departmentId: string): void {
  if (!canManageUnitRecords(context, "work.projects.manage", departmentId)) {
    throw outOfScope("คุณไม่มีสิทธิ์จัดการโครงการของหน่วยงานนี้");
  }
}

async function assertReferences(
  tx: Tx,
  context: WorkContext,
  input: ProjectInput,
  previous?: { departmentId: string; workPlanId: string | null; managerPersonnelId: string | null },
): Promise<void> {
  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    throw invalid("INVALID_DATE_RANGE", "วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น");
  }
  if (input.departmentId !== previous?.departmentId) {
    await assertActiveDepartment(tx, input.departmentId);
  }

  if (input.workPlanId && input.workPlanId !== previous?.workPlanId) {
    // Shared lock: the plan cannot be closed while this project joins it.
    await tx.$queryRaw`SELECT id FROM work_plans WHERE id = ${input.workPlanId}::uuid FOR SHARE`;
    const plan = await tx.workPlan.findUnique({ where: { id: input.workPlanId } });
    if (!plan || !canViewUnitRecords(context, "work.plans.read", plan.departmentId)) {
      throw invalid("PLAN_NOT_FOUND", "ไม่พบแผนงานที่เลือก");
    }
    if (!OPEN_WORK_PLAN_STATUSES.includes(plan.status)) {
      throw invalid("PLAN_CLOSED", "แผนงานที่เลือกปิดหรือยกเลิกแล้ว");
    }
  }

  if (input.managerPersonnelId && input.managerPersonnelId !== previous?.managerPersonnelId) {
    const manager = await tx.personnel.findUnique({ where: { id: input.managerPersonnelId } });
    if (!manager || manager.status !== "ACTIVE") {
      throw invalid("MANAGER_NOT_ACTIVE", "ผู้จัดการโครงการต้องเป็นบุคลากรที่ปฏิบัติงานอยู่");
    }
  }
}

async function lockProject(tx: Tx, projectId: string, context: WorkContext) {
  await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId}::uuid FOR UPDATE`;
  const project = await tx.project.findUnique({ where: { id: projectId } });
  if (!project || !canViewUnitRecords(context, "work.projects.read", project.departmentId)) {
    throw projectNotFound();
  }
  assertManages(context, project.departmentId);
  return project;
}

const toData = (input: ProjectInput) => ({
  code: input.code,
  name: input.name,
  description: input.description ?? null,
  departmentId: input.departmentId,
  workPlanId: input.workPlanId ?? null,
  managerPersonnelId: input.managerPersonnelId ?? null,
  startDate: input.startDate ?? null,
  endDate: input.endDate ?? null,
});

export async function createProject(
  input: ProjectInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireCan(context, "work.projects.manage");
  assertManages(context, input.departmentId);

  try {
    return await prisma.$transaction(async (tx) => {
      await assertReferences(tx, context, input);
      const project = await tx.project.create({
        data: { ...toData(input), createdById: actor.actorUserId },
      });
      await writeRecordAudit(tx, actor, "work.project.created", "project", project.id, {
        code: project.code,
        name: project.name,
      });
      return project.id;
    });
  } catch (error) {
    if (isUniqueError(error)) throw duplicateCode();
    throw error;
  }
}

export async function updateProject(
  projectId: string,
  input: ProjectInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.projects.manage");

  try {
    await prisma.$transaction(async (tx) => {
      const project = await lockProject(tx, projectId, context);
      if (!OPEN_PROJECT_STATUSES.includes(project.status)) {
        throw conflict("PROJECT_LOCKED", "โครงการที่สิ้นสุดแล้วแก้ไขไม่ได้");
      }
      assertManages(context, input.departmentId);
      await assertReferences(tx, context, input, project);

      await tx.project.update({ where: { id: projectId }, data: toData(input) });
      await writeRecordAudit(tx, actor, "work.project.updated", "project", projectId, {
        before: { code: project.code, name: project.name },
        after: { code: input.code, name: input.name },
      });
    });
  } catch (error) {
    if (isUniqueError(error)) throw duplicateCode();
    throw error;
  }
}

export async function setProjectStatus(
  projectId: string,
  status: ProjectStatus,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.projects.manage");

  await prisma.$transaction(async (tx) => {
    const project = await lockProject(tx, projectId, context);
    if (!PROJECT_TRANSITIONS[project.status].includes(status)) {
      throw conflict("INVALID_STATUS_CHANGE", "ไม่สามารถเปลี่ยนเป็นสถานะนี้ได้");
    }

    if (!OPEN_PROJECT_STATUSES.includes(status)) {
      const open = await tx.task.count({
        where: { projectId, status: { notIn: [...CLOSED_TASK_STATUSES] } },
      });
      if (open > 0) {
        throw conflict("PROJECT_HAS_OPEN_TASKS", `ยังมีงานที่ไม่สิ้นสุด ${open} งานในโครงการนี้`);
      }
    } else if (!OPEN_PROJECT_STATUSES.includes(project.status) && project.workPlanId) {
      const plan = await tx.workPlan.findUnique({ where: { id: project.workPlanId } });
      if (plan && !OPEN_WORK_PLAN_STATUSES.includes(plan.status)) {
        throw conflict("PLAN_CLOSED", "ต้องเปิดแผนงานก่อนเปิดโครงการอีกครั้ง");
      }
    }

    await tx.project.update({ where: { id: projectId }, data: { status } });
    await writeRecordAudit(tx, actor, "work.project.status_changed", "project", projectId, {
      from: project.status,
      to: status,
    });
  });
}

/** Projects that tasks can still be added to, within the viewer's departments. */
export function listProjectOptions(context: WorkContext, openOnly = true) {
  return prisma.project.findMany({
    where: {
      AND: [
        unitRecordWhere(context, "work.projects.read"),
        openOnly ? { status: { in: [...OPEN_PROJECT_STATUSES] } } : {},
      ],
    },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  });
}

export async function queryProjects(context: WorkContext, query: ProjectListQuery) {
  const filters: Prisma.ProjectWhereInput[] = [unitRecordWhere(context, "work.projects.read")];
  if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.workPlanId) filters.push({ workPlanId: query.workPlanId });
  if (query.q) {
    filters.push({
      OR: [
        { code: { contains: query.q, mode: "insensitive" } },
        { name: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.ProjectWhereInput = { AND: filters };

  const [projects, total] = await Promise.all([
    prisma.project.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { code: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        department: { select: { name: true } },
        workPlan: { select: { code: true } },
        manager: { select: { displayName: true } },
        tasks: { select: { status: true, progress: true } },
      },
    }),
    prisma.project.count({ where }),
  ]);

  return {
    rows: projects.map((project) => {
      const rollup = rollupProgress(project.tasks);
      return {
        id: project.id,
        code: project.code,
        name: project.name,
        status: project.status,
        departmentName: project.department.name,
        planCode: project.workPlan?.code ?? null,
        managerName: project.manager?.displayName ?? null,
        endDate: project.endDate,
        taskTotal: rollup.total,
        taskCompleted: rollup.completed,
        progress: rollup.progress,
      };
    }),
    total,
    page: query.page,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getProjectDetail(
  projectId: string,
  context: WorkContext,
  today: Date = todayInBangkok(),
) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      department: { select: { name: true } },
      workPlan: { select: { id: true, code: true, name: true } },
      manager: { select: { displayName: true } },
      tasks: { select: { status: true, progress: true } },
    },
  });

  if (!project || !canViewUnitRecords(context, "work.projects.read", project.departmentId)) {
    throw projectNotFound();
  }

  // The roll-up covers the whole project; the list only what this user may see.
  const tasks = await prisma.task.findMany({
    where: { AND: [visibleTaskWhere(context), { projectId }] },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { taskNo: "asc" }],
    take: 100,
    include: listInclude,
  });

  return {
    project,
    rollup: rollupProgress(project.tasks),
    tasks: tasks.map((task) => toListRow(task, today)),
    activity: await listRecordActivity("project", projectId),
    canManage: canManageUnitRecords(context, "work.projects.manage", project.departmentId),
  };
}
