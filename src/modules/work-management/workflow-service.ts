import "server-only";
import type { ApproverType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { isUniqueError } from "@/lib/db/errors";
import { writeAudit } from "@/modules/identity/audit-service";
import { hasPermission } from "@/modules/identity/permissions";
import type { ActorContext } from "@/modules/identity/user-service";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, invalid, missing, requireCan } from "@/modules/work-management/errors";
import type { Tx } from "@/modules/work-management/task-transaction";

export const MAX_APPROVAL_STEPS = 5;

export interface WorkflowInput {
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
  isDefault: boolean;
  steps: Array<{ name: string; approverType: ApproverType; roleId?: string }>;
}

export function listWorkflows() {
  return prisma.approvalWorkflow.findMany({
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    include: {
      steps: { orderBy: { stepOrder: "asc" }, include: { role: { select: { name: true } } } },
      _count: { select: { tasks: true } },
    },
  });
}

export async function getWorkflow(workflowId: string) {
  const workflow = await prisma.approvalWorkflow.findUnique({
    where: { id: workflowId },
    include: { steps: { orderBy: { stepOrder: "asc" } } },
  });
  if (!workflow) throw missing("WORKFLOW_NOT_FOUND", "ไม่พบขั้นตอนอนุมัติ");
  return workflow;
}

/** Roles that can be named as approvers: only those able to review work. */
export function listApproverRoles() {
  return prisma.role.findMany({
    where: { permissions: { some: { permission: { code: "work.tasks.review" } } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

async function buildSteps(tx: Tx, steps: WorkflowInput["steps"]) {
  if (steps.length === 0 || steps.length > MAX_APPROVAL_STEPS) {
    throw invalid("WORKFLOW_STEPS_REQUIRED", `ต้องมีขั้นตอน 1–${MAX_APPROVAL_STEPS} ขั้น`);
  }

  for (const step of steps) {
    if (step.approverType !== "ROLE") continue;

    const role = step.roleId
      ? await tx.role.findUnique({
          where: { id: step.roleId },
          include: { permissions: { include: { permission: { select: { code: true } } } } },
        })
      : null;
    const codes = role?.permissions.map((entry) => entry.permission.code) ?? [];

    if (!hasPermission(codes, "work.tasks.review")) {
      throw invalid("ROLE_CANNOT_REVIEW", "บทบาทที่เลือกไม่มีสิทธิ์ตรวจและอนุมัติงาน");
    }
  }

  return steps.map((step, index) => ({
    stepOrder: index + 1,
    name: step.name,
    approverType: step.approverType,
    roleId: step.approverType === "ROLE" ? step.roleId! : null,
  }));
}

async function save(
  workflowId: string | null,
  input: WorkflowInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireCan(context, "work.workflows.manage");

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = workflowId
        ? await tx.approvalWorkflow.findUnique({ where: { id: workflowId } })
        : null;
      if (workflowId && !existing) throw missing("WORKFLOW_NOT_FOUND", "ไม่พบขั้นตอนอนุมัติ");

      // New tasks always need a usable default, so it can only be moved.
      if (existing?.isDefault && (!input.isDefault || !input.isActive)) {
        throw invalid(
          "DEFAULT_WORKFLOW_REQUIRED",
          "ต้องกำหนดขั้นตอนอื่นเป็นค่าเริ่มต้นก่อนยกเลิกค่าเริ่มต้นหรือปิดใช้งาน",
        );
      }
      if (input.isDefault && !input.isActive) {
        throw invalid("DEFAULT_WORKFLOW_REQUIRED", "ขั้นตอนค่าเริ่มต้นต้องเปิดใช้งาน");
      }

      const steps = await buildSteps(tx, input.steps);
      if (input.isDefault) {
        await tx.approvalWorkflow.updateMany({
          where: { isDefault: true, ...(workflowId ? { id: { not: workflowId } } : {}) },
          data: { isDefault: false },
        });
      }

      const data = {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        isActive: input.isActive,
        isDefault: input.isDefault,
      };
      const saved = existing
        ? await tx.approvalWorkflow.update({
            where: { id: existing.id },
            data: { ...data, steps: { deleteMany: {}, create: steps } },
          })
        : await tx.approvalWorkflow.create({ data: { ...data, steps: { create: steps } } });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: existing ? "work.workflow.updated" : "work.workflow.created",
          entityType: "approval_workflow",
          entityId: saved.id,
          changes: {
            code: input.code,
            isDefault: input.isDefault,
            isActive: input.isActive,
            steps: steps.map((step) => ({ ...step })),
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return saved.id;
    });
  } catch (error) {
    if (isUniqueError(error)) {
      throw conflict("DUPLICATE_WORKFLOW_CODE", "รหัสขั้นตอนอนุมัตินี้ถูกใช้งานแล้ว");
    }
    throw error;
  }
}

export function createWorkflow(
  input: WorkflowInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  return save(null, input, actor, context);
}

export async function updateWorkflow(
  workflowId: string,
  input: WorkflowInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  await save(workflowId, input, actor, context);
}
