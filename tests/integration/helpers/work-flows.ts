/** Service-level shortcuts that drive a task to a given point in its lifecycle. */
import { prisma } from "@/lib/db/prisma";
import { decideApproval } from "@/modules/work-management/approval-service";
import { startTask, submitTask } from "@/modules/work-management/task-execution-service";
import { createTask, type CreateTaskInput } from "@/modules/work-management/task-service";
import { loadWorkContext } from "@/modules/work-management/work-context-service";
import { actorOf, type Member, type WorkWorld } from "./work";

export const as = async (userId: string) =>
  [actorOf(userId), await loadWorkContext(userId)] as const;

export async function newTask(
  world: WorkWorld,
  overrides: Partial<CreateTaskInput> = {},
  creator: string = world.head.userId,
): Promise<string> {
  return createTask(
    {
      title: "ปรับปรุงระบบเครือข่าย",
      departmentId: world.departmentA,
      teamId: world.teamA,
      priority: "NORMAL",
      minEvidenceCount: 0,
      asDraft: false,
      assigneeIds: [world.staff.personnelId],
      primaryId: world.staff.personnelId,
      ...overrides,
    },
    ...(await as(creator)),
  );
}

export async function submittedTask(
  world: WorkWorld,
  overrides: Partial<CreateTaskInput> = {},
  worker: Member = world.staff,
): Promise<string> {
  const taskId = await newTask(world, overrides);
  await startTask(taskId, ...(await as(worker.userId)));
  await submitTask(taskId, { note: "เสร็จแล้ว" }, ...(await as(worker.userId)));
  return taskId;
}

export function currentStep(taskId: string) {
  return prisma.taskApproval.findFirstOrThrow({
    where: { taskId, status: "PENDING" },
    orderBy: [{ round: "desc" }, { stepOrder: "asc" }],
  });
}

export async function decide(
  taskId: string,
  userId: string,
  decision: "APPROVE" | "RETURN" = "APPROVE",
  comment?: string,
): Promise<void> {
  const step = await currentStep(taskId);
  await decideApproval(taskId, { approvalId: step.id, decision, comment }, ...(await as(userId)));
}

export const taskRow = (taskId: string) => prisma.task.findUniqueOrThrow({ where: { id: taskId } });
