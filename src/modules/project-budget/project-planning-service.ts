/** Planning and results of the Phase 4 project registry (ADR-0008 §1). */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { ProjectStatus } from "@/generated/prisma/enums";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import type { ActorContext } from "@/modules/identity/user-service";
import { visibleBudgetPlanWhere } from "@/modules/project-budget/access";
import {
  APPROVED_PLAN_STATUSES,
  money,
  subtractMoney,
  sumMoney,
} from "@/modules/project-budget/rules";
import type { MilestoneInput, ProjectResultInput } from "@/modules/project-budget/schemas";
import { auditRecord, transaction, type Tx } from "@/modules/service-shared/records";
import { can, type WorkContext } from "@/modules/work-management/access";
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
} from "@/modules/work-management/planning-rules";
import { userName } from "@/modules/work-management/task-query-service";

const MANAGE = "work.projects.manage";
const RESULT_STATUSES: readonly ProjectStatus[] = ["ACTIVE", "COMPLETED"];

const projectNotFound = () => missing("PROJECT_NOT_FOUND", "ไม่พบโครงการที่ระบุ");

const audit = (
  tx: Tx,
  actor: ActorContext,
  action: string,
  projectId: string,
  changes: Prisma.InputJsonValue,
) => auditRecord(tx, actor, action, "project", projectId, changes);

/** Locks the project and checks the caller may change it. */
async function withProject<T>(
  projectId: string,
  context: WorkContext,
  run: (
    tx: Tx,
    project: { id: string; status: ProjectStatus; objective: string | null },
  ) => Promise<T>,
): Promise<T> {
  requireCan(context, MANAGE);

  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId}::uuid FOR UPDATE`;
    const project = await tx.project.findUnique({ where: { id: projectId } });
    if (!project || !canViewUnitRecords(context, "work.projects.read", project.departmentId)) {
      throw projectNotFound();
    }
    if (!canManageUnitRecords(context, MANAGE, project.departmentId)) {
      throw outOfScope("คุณไม่มีสิทธิ์จัดการโครงการของหน่วยงานนี้");
    }
    return run(tx, project);
  });
}

function assertOpen(status: ProjectStatus): void {
  if (!OPEN_PROJECT_STATUSES.includes(status)) {
    throw conflict("PROJECT_LOCKED", "โครงการที่สิ้นสุดแล้วแก้ไขแผนไม่ได้");
  }
}

export async function setProjectObjective(
  projectId: string,
  objective: string | undefined,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  await withProject(projectId, context, async (tx, project) => {
    assertOpen(project.status);
    await tx.project.update({
      where: { id: projectId },
      data: { objective: objective?.trim() || null },
    });
    await audit(tx, actor, "work.project.objective_updated", projectId, {
      before: project.objective,
      after: objective?.trim() || null,
    });
  });
}

export async function addMilestone(
  projectId: string,
  input: { name: string; dueDate: Date },
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  return withProject(projectId, context, async (tx, project) => {
    assertOpen(project.status);
    const milestone = await tx.projectMilestone.create({
      data: { projectId, name: input.name, dueDate: input.dueDate },
    });
    await audit(tx, actor, "work.project.milestone_added", projectId, { name: input.name });
    return milestone.id;
  });
}

const milestoneNotFound = () => missing("MILESTONE_NOT_FOUND", "ไม่พบเป้าหมายโครงการ");

async function projectIdOfMilestone(milestoneId: string): Promise<string> {
  const milestone = await prisma.projectMilestone.findUnique({ where: { id: milestoneId } });
  if (!milestone) throw milestoneNotFound();
  return milestone.projectId;
}

export async function updateMilestone(
  milestoneId: string,
  input: MilestoneInput,
  actor: ActorContext,
  context: WorkContext,
  today: Date = todayInBangkok(),
): Promise<void> {
  requireCan(context, MANAGE);
  const projectId = await projectIdOfMilestone(milestoneId);

  await withProject(projectId, context, async (tx, project) => {
    assertOpen(project.status);
    if (input.completedOn && input.completedOn > today) {
      throw invalid("DATE_IN_FUTURE", "วันที่ทำเสร็จต้องไม่เป็นวันในอนาคต");
    }
    await tx.projectMilestone.update({
      where: { id: milestoneId },
      data: { name: input.name, dueDate: input.dueDate, completedOn: input.completedOn ?? null },
    });
    await audit(tx, actor, "work.project.milestone_updated", projectId, {
      name: input.name,
      completedOn: input.completedOn?.toISOString() ?? null,
    });
  });
}

export async function removeMilestone(
  milestoneId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireCan(context, MANAGE);
  const projectId = await projectIdOfMilestone(milestoneId);

  await withProject(projectId, context, async (tx, project) => {
    assertOpen(project.status);
    const removed = await tx.projectMilestone.delete({ where: { id: milestoneId } });
    await audit(tx, actor, "work.project.milestone_removed", projectId, { name: removed.name });
  });
  return projectId;
}

export async function saveProjectResult(
  projectId: string,
  input: ProjectResultInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  await withProject(projectId, context, async (tx, project) => {
    if (!RESULT_STATUSES.includes(project.status)) {
      throw conflict("RESULT_NOT_ALLOWED", "บันทึกผลได้เมื่อโครงการกำลังดำเนินการหรือเสร็จสิ้น");
    }
    const data = {
      summary: input.summary,
      outputs: input.outputs ?? null,
      problems: input.problems ?? null,
      recommendations: input.recommendations ?? null,
      recordedById: actor.actorUserId,
    };
    const previous = await tx.projectResult.findUnique({ where: { projectId } });
    await tx.projectResult.upsert({
      where: { projectId },
      create: { projectId, ...data },
      update: data,
    });
    await audit(tx, actor, "work.project.result_saved", projectId, {
      previousSummary: previous?.summary ?? null,
    });
  });
}

/** Budget of one project, limited to approved plans the viewer may see. */
async function projectBudget(projectId: string, context: WorkContext) {
  if (!can(context, "budget.plans.read")) return null;

  const items = await prisma.budgetItem.findMany({
    where: {
      projectId,
      plan: {
        AND: [visibleBudgetPlanWhere(context), { status: { in: [...APPROVED_PLAN_STATUSES] } }],
      },
    },
    orderBy: [{ plan: { code: "asc" } }, { name: "asc" }],
    include: { plan: { select: { id: true, code: true } } },
  });
  const allocated = sumMoney(items.map((item) => item.allocatedAmount));
  const spent = sumMoney(items.map((item) => item.spentAmount));

  return {
    allocated,
    spent,
    remaining: subtractMoney(allocated, spent),
    items: items.map((item) => ({
      id: item.id,
      planId: item.plan.id,
      planCode: item.plan.code,
      name: item.name,
      allocated: money(item.allocatedAmount),
      spent: money(item.spentAmount),
    })),
  };
}

export async function getProjectPlanning(projectId: string, context: WorkContext) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      milestones: { orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }] },
      result: { include: { recordedBy: userName } },
    },
  });
  if (!project || !canViewUnitRecords(context, "work.projects.read", project.departmentId)) {
    throw projectNotFound();
  }

  const canManage = canManageUnitRecords(context, MANAGE, project.departmentId);
  const { result } = project;

  return {
    objective: project.objective,
    milestones: project.milestones,
    result: result
      ? {
          summary: result.summary,
          outputs: result.outputs,
          problems: result.problems,
          recommendations: result.recommendations,
          recordedByName: displayNameOf(result.recordedBy),
          updatedAt: result.updatedAt,
        }
      : null,
    budget: await projectBudget(projectId, context),
    canManage,
    canEditPlan: canManage && OPEN_PROJECT_STATUSES.includes(project.status),
    canRecordResult: canManage && RESULT_STATUSES.includes(project.status),
  };
}
