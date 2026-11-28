import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { WorkPlanStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { isUniqueError } from "@/lib/db/errors";
import type { ActorContext } from "@/modules/identity/user-service";
import type { WorkContext } from "@/modules/work-management/access";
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
  rollupProgress,
  WORK_PLAN_TRANSITIONS,
} from "@/modules/work-management/planning-rules";
import {
  assertActiveDepartment,
  listRecordActivity,
  unitRecordWhere,
  writeRecordAudit,
} from "@/modules/work-management/planning-shared";
import type { WorkPlanInput, WorkPlanListQuery } from "@/modules/work-management/schemas";
import type { Tx } from "@/modules/work-management/task-transaction";

const planNotFound = () => missing("PLAN_NOT_FOUND", "ไม่พบแผนงานที่ระบุ");
const duplicateCode = () => conflict("DUPLICATE_PLAN_CODE", "รหัสแผนงานนี้ถูกใช้งานแล้ว");

function assertManages(context: WorkContext, departmentId: string): void {
  if (!canManageUnitRecords(context, "work.plans.manage", departmentId)) {
    throw outOfScope("คุณไม่มีสิทธิ์จัดการแผนงานของหน่วยงานนี้");
  }
}

async function assertOpenFiscalYear(tx: Tx, fiscalYearId: string): Promise<void> {
  const fiscalYear = await tx.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) throw invalid("FISCAL_YEAR_NOT_FOUND", "ไม่พบปีงบประมาณที่เลือก");
  if (fiscalYear.isClosed) {
    throw invalid("FISCAL_YEAR_CLOSED", "ปีงบประมาณที่เลือกถูกปิดแล้ว");
  }
}

/** Locks the plan and returns it only to users who may see it. */
async function lockPlan(tx: Tx, planId: string, context: WorkContext) {
  await tx.$queryRaw`SELECT id FROM work_plans WHERE id = ${planId}::uuid FOR UPDATE`;
  const plan = await tx.workPlan.findUnique({ where: { id: planId } });
  if (!plan || !canViewUnitRecords(context, "work.plans.read", plan.departmentId)) {
    throw planNotFound();
  }
  assertManages(context, plan.departmentId);
  return plan;
}

export async function createWorkPlan(
  input: WorkPlanInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireCan(context, "work.plans.manage");
  assertManages(context, input.departmentId);

  try {
    return await prisma.$transaction(async (tx) => {
      await assertOpenFiscalYear(tx, input.fiscalYearId);
      await assertActiveDepartment(tx, input.departmentId);

      const plan = await tx.workPlan.create({
        data: { ...input, createdById: actor.actorUserId },
      });
      await writeRecordAudit(tx, actor, "work.plan.created", "work_plan", plan.id, {
        code: plan.code,
        name: plan.name,
      });
      return plan.id;
    });
  } catch (error) {
    if (isUniqueError(error)) throw duplicateCode();
    throw error;
  }
}

export async function updateWorkPlan(
  planId: string,
  input: WorkPlanInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.plans.manage");

  try {
    await prisma.$transaction(async (tx) => {
      const plan = await lockPlan(tx, planId, context);
      if (!OPEN_WORK_PLAN_STATUSES.includes(plan.status)) {
        throw conflict("PLAN_LOCKED", "แผนงานที่ปิดหรือยกเลิกแล้วแก้ไขไม่ได้");
      }
      assertManages(context, input.departmentId);
      if (input.fiscalYearId !== plan.fiscalYearId) {
        await assertOpenFiscalYear(tx, input.fiscalYearId);
      }
      if (input.departmentId !== plan.departmentId) {
        await assertActiveDepartment(tx, input.departmentId);
      }

      await tx.workPlan.update({
        where: { id: planId },
        data: { ...input, description: input.description ?? null },
      });
      await writeRecordAudit(tx, actor, "work.plan.updated", "work_plan", planId, {
        before: { code: plan.code, name: plan.name },
        after: { code: input.code, name: input.name },
      });
    });
  } catch (error) {
    if (isUniqueError(error)) throw duplicateCode();
    throw error;
  }
}

export async function setWorkPlanStatus(
  planId: string,
  status: WorkPlanStatus,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.plans.manage");

  await prisma.$transaction(async (tx) => {
    const plan = await lockPlan(tx, planId, context);
    if (!WORK_PLAN_TRANSITIONS[plan.status].includes(status)) {
      throw conflict("INVALID_STATUS_CHANGE", "ไม่สามารถเปลี่ยนเป็นสถานะนี้ได้");
    }

    if (OPEN_WORK_PLAN_STATUSES.includes(status)) {
      await assertOpenFiscalYear(tx, plan.fiscalYearId);
    } else {
      const open = await tx.project.count({
        where: { workPlanId: planId, status: { in: [...OPEN_PROJECT_STATUSES] } },
      });
      if (open > 0) {
        throw conflict("PLAN_HAS_OPEN_PROJECTS", `ยังมีโครงการที่ไม่สิ้นสุด ${open} โครงการในแผนนี้`);
      }
    }

    await tx.workPlan.update({ where: { id: planId }, data: { status } });
    await writeRecordAudit(tx, actor, "work.plan.status_changed", "work_plan", planId, {
      from: plan.status,
      to: status,
    });
  });
}

/** Plans open to new projects within the manager's departments. */
export function listWorkPlanOptions(context: WorkContext) {
  return prisma.workPlan.findMany({
    where: {
      AND: [
        unitRecordWhere(context, "work.plans.read"),
        { status: { in: [...OPEN_WORK_PLAN_STATUSES] } },
      ],
    },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  });
}

const projectTasks = {
  projects: { select: { tasks: { select: { status: true, progress: true } } } },
} satisfies Prisma.WorkPlanInclude;

export async function queryWorkPlans(context: WorkContext, query: WorkPlanListQuery) {
  const filters: Prisma.WorkPlanWhereInput[] = [unitRecordWhere(context, "work.plans.read")];
  if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.fiscalYearId) filters.push({ fiscalYearId: query.fiscalYearId });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.q) {
    filters.push({
      OR: [
        { code: { contains: query.q, mode: "insensitive" } },
        { name: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.WorkPlanWhereInput = { AND: filters };

  const [plans, total] = await Promise.all([
    prisma.workPlan.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { code: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        ...projectTasks,
        department: { select: { name: true } },
        fiscalYear: { select: { year: true } },
      },
    }),
    prisma.workPlan.count({ where }),
  ]);

  return {
    rows: plans.map((plan) => ({
      id: plan.id,
      code: plan.code,
      name: plan.name,
      status: plan.status,
      fiscalYear: plan.fiscalYear.year,
      departmentName: plan.department.name,
      projectCount: plan.projects.length,
      progress: rollupProgress(plan.projects.flatMap((project) => project.tasks)).progress,
    })),
    total,
    page: query.page,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getWorkPlanDetail(planId: string, context: WorkContext) {
  const plan = await prisma.workPlan.findUnique({
    where: { id: planId },
    include: {
      department: { select: { name: true } },
      fiscalYear: { select: { year: true } },
      projects: {
        orderBy: { code: "asc" },
        include: { tasks: { select: { status: true, progress: true } } },
      },
    },
  });

  if (!plan || !canViewUnitRecords(context, "work.plans.read", plan.departmentId)) {
    throw planNotFound();
  }

  return {
    plan,
    projects: plan.projects
      .filter((project) => canViewUnitRecords(context, "work.projects.read", project.departmentId))
      .map((project) => ({
        id: project.id,
        code: project.code,
        name: project.name,
        status: project.status,
        ...rollupProgress(project.tasks),
      })),
    rollup: rollupProgress(plan.projects.flatMap((project) => project.tasks)),
    activity: await listRecordActivity("work_plan", planId),
    canManage: canManageUnitRecords(context, "work.plans.manage", plan.departmentId),
  };
}
