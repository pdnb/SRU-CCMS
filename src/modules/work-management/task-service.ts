import "server-only";
import type { TaskPriority, TaskStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { getFiscalYear } from "@/lib/datetime/fiscal-year";
import type { ActorContext } from "@/modules/identity/user-service";
import { notifyTaskAssigned } from "@/modules/notification/events/task-events";
import {
  canManageUnit,
  canViewTask,
  scopeFor,
  type UnitShape,
  type WorkContext,
} from "@/modules/work-management/access";
import {
  conflict,
  denied,
  invalid,
  invalidStatus,
  outOfScope,
  requireCan,
  requireText,
  taskLocked,
  taskNotFound,
} from "@/modules/work-management/errors";
import {
  canViewUnitRecords,
  OPEN_PROJECT_STATUSES,
} from "@/modules/work-management/planning-rules";
import { canTransition, taskCapabilities } from "@/modules/work-management/task-lifecycle";
import {
  accessShape,
  auditTask,
  changeStatus,
  withLockedTask,
  type LockedTask,
  type Tx,
} from "@/modules/work-management/task-transaction";

export interface TaskFieldsInput {
  title: string;
  description?: string;
  departmentId: string;
  teamId?: string;
  projectId?: string;
  priority: TaskPriority;
  startDate?: Date;
  dueDate?: Date;
  minEvidenceCount: number;
  approvalWorkflowId?: string;
}

export interface AssigneeInput {
  assigneeIds: string[];
  primaryId?: string;
}

export type CreateTaskInput = TaskFieldsInput & AssigneeInput & { asDraft: boolean };

function assertDateRange(input: TaskFieldsInput): void {
  if (input.startDate && input.dueDate && input.dueDate < input.startDate) {
    throw invalid("INVALID_DATE_RANGE", "วันครบกำหนดต้องไม่ก่อนวันเริ่มต้น");
  }
}

/** Validates referenced records; unchanged references stay valid even if since closed. */
async function assertReferences(
  tx: Tx,
  context: WorkContext,
  input: TaskFieldsInput & { approvalWorkflowId: string },
  previous?: LockedTask,
): Promise<void> {
  if (input.teamId) {
    const team = await tx.team.findUnique({ where: { id: input.teamId } });
    if (!team) throw invalid("TEAM_NOT_FOUND", "ไม่พบทีมที่เลือก");
    if (team.departmentId !== input.departmentId) {
      throw invalid("TEAM_DEPARTMENT_MISMATCH", "ทีมต้องอยู่ในหน่วยงานเดียวกับงาน");
    }
    if (input.teamId !== previous?.teamId && !team.isActive) {
      throw invalid("TEAM_INACTIVE", "ทีมที่เลือกถูกปิดใช้งานแล้ว");
    }
  }

  if (input.departmentId !== previous?.departmentId) {
    const department = await tx.department.findUnique({ where: { id: input.departmentId } });
    if (!department) throw invalid("DEPARTMENT_NOT_FOUND", "ไม่พบหน่วยงานที่เลือก");
    if (!department.isActive) {
      throw invalid("DEPARTMENT_INACTIVE", "หน่วยงานที่เลือกถูกปิดใช้งานแล้ว");
    }
  }

  if (input.projectId && input.projectId !== previous?.projectId) {
    // Shared lock: the project cannot be closed while this task joins it.
    await tx.$queryRaw`SELECT id FROM projects WHERE id = ${input.projectId}::uuid FOR SHARE`;
    const project = await tx.project.findUnique({ where: { id: input.projectId } });
    if (!project || !canViewUnitRecords(context, "work.projects.read", project.departmentId)) {
      throw invalid("PROJECT_NOT_FOUND", "ไม่พบโครงการที่เลือก");
    }
    if (!OPEN_PROJECT_STATUSES.includes(project.status)) {
      throw invalid("PROJECT_CLOSED", "โครงการที่เลือกสิ้นสุดแล้ว");
    }
  }

  if (input.approvalWorkflowId !== previous?.approvalWorkflowId) {
    const workflow = await tx.approvalWorkflow.findUnique({
      where: { id: input.approvalWorkflowId },
      include: { _count: { select: { steps: true } } },
    });
    if (!workflow || !workflow.isActive || workflow._count.steps === 0) {
      throw invalid("WORKFLOW_UNAVAILABLE", "ขั้นตอนอนุมัติที่เลือกใช้งานไม่ได้");
    }
  }
}

/** Whom the assigner may add: their department, or members of the task's team. */
async function assertAssignable(
  tx: Tx,
  context: WorkContext,
  unit: UnitShape,
  personnelIds: readonly string[],
): Promise<void> {
  if (personnelIds.length === 0) return;

  const people = await tx.personnel.findMany({
    where: { id: { in: [...personnelIds] } },
    select: {
      id: true,
      status: true,
      assignments: { where: { endDate: null }, select: { departmentId: true } },
      teamMemberships: { where: { endDate: null }, select: { teamId: true } },
    },
  });

  if (people.length !== personnelIds.length) {
    throw invalid("ASSIGNEE_NOT_FOUND", "ไม่พบบุคลากรที่เลือก");
  }
  if (people.some((person) => person.status !== "ACTIVE")) {
    throw invalid("ASSIGNEE_NOT_ACTIVE", "มอบหมายได้เฉพาะบุคลากรที่อยู่ในสถานะปฏิบัติงาน");
  }

  const scope = scopeFor(context, "work.tasks.assign");
  if (scope === "ALL") return;

  const permitted = people.every((person) => {
    const inTeam =
      unit.teamId !== null &&
      person.teamMemberships.some((membership) => membership.teamId === unit.teamId);
    const inDepartment = person.assignments.some((assignment) =>
      context.departmentIds.includes(assignment.departmentId),
    );
    return inTeam || (scope === "DEPARTMENT" && inDepartment);
  });

  if (!permitted) {
    throw denied("ASSIGNEE_OUT_OF_SCOPE", "มีบุคลากรที่อยู่นอกขอบเขตการมอบหมายของคุณ");
  }
}

function normalizeAssignees(input: AssigneeInput) {
  const ids = [...new Set(input.assigneeIds)];

  if (ids.length > 0 && (!input.primaryId || !ids.includes(input.primaryId))) {
    throw invalid("PRIMARY_REQUIRED", "กรุณาเลือกผู้รับผิดชอบหลักจากรายชื่อผู้รับผิดชอบ");
  }

  return { ids, primaryId: ids.length > 0 ? input.primaryId! : null };
}

async function nextTaskNumber(tx: Tx, now: Date): Promise<string> {
  const year = getFiscalYear(now).beYear;
  const [row] = await tx.$queryRaw<Array<{ last_value: number }>>`
    INSERT INTO task_number_sequences (fiscal_year, last_value) VALUES (${year}, 1)
    ON CONFLICT (fiscal_year)
    DO UPDATE SET last_value = task_number_sequences.last_value + 1
    RETURNING last_value`;

  return `TSK-${year}-${String(row!.last_value).padStart(6, "0")}`;
}

export async function createTask(
  input: CreateTaskInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireCan(context, "work.tasks.create");

  const unit = { departmentId: input.departmentId, teamId: input.teamId ?? null };
  if (!canManageUnit(context, "work.tasks.create", unit)) {
    throw outOfScope("คุณไม่มีสิทธิ์สร้างงานให้หน่วยงานหรือทีมนี้");
  }

  const assignees = normalizeAssignees(input);
  if (assignees.ids.length > 0) {
    requireCan(context, "work.tasks.assign");
    if (!canManageUnit(context, "work.tasks.assign", unit)) throw outOfScope();
  }
  assertDateRange(input);

  return prisma.$transaction(
    async (tx) => {
      const approvalWorkflowId =
        input.approvalWorkflowId ??
        (await tx.approvalWorkflow.findFirst({ where: { isDefault: true } }))?.id;

      if (!approvalWorkflowId) {
        throw invalid("WORKFLOW_UNAVAILABLE", "ยังไม่ได้ตั้งค่าขั้นตอนอนุมัติเริ่มต้น");
      }

      await assertReferences(tx, context, { ...input, approvalWorkflowId });
      await assertAssignable(tx, context, unit, assignees.ids);

      const status: TaskStatus = input.asDraft
        ? "DRAFT"
        : assignees.ids.length > 0
          ? "ASSIGNED"
          : "PENDING";

      // One instant for everything that happens at creation, for a stable timeline.
      const now = new Date();
      const task = await tx.task.create({
        data: {
          taskNo: await nextTaskNumber(tx, now),
          createdAt: now,
          title: input.title,
          description: input.description,
          departmentId: input.departmentId,
          teamId: input.teamId,
          projectId: input.projectId,
          approvalWorkflowId,
          priority: input.priority,
          startDate: input.startDate,
          dueDate: input.dueDate,
          minEvidenceCount: input.minEvidenceCount,
          status,
          createdById: actor.actorUserId,
          assignees: {
            create: assignees.ids.map((personnelId) => ({
              personnelId,
              isPrimary: personnelId === assignees.primaryId,
              assignedById: actor.actorUserId,
              assignedAt: now,
            })),
          },
          statusHistory: {
            create: { toStatus: status, actorId: actor.actorUserId, createdAt: now },
          },
        },
      });

      await auditTask(tx, actor, "work.task.created", task.id, {
        taskNo: task.taskNo,
        title: task.title,
        status,
        assigneeIds: assignees.ids,
        primaryId: assignees.primaryId,
      });

      if (status === "ASSIGNED") {
        await notifyTaskAssigned(tx, task.id, assignees.ids, actor.actorUserId);
      }

      return task.id;
    },
    { maxWait: 10_000, timeout: 15_000 },
  );
}

const asText = (value: unknown): string | number | null =>
  value instanceof Date
    ? value.toISOString().slice(0, 10)
    : ((value as string | number | null | undefined) ?? null);

function assertManages(
  context: WorkContext,
  permission: "work.tasks.update" | "work.tasks.assign",
  task: LockedTask,
): void {
  if (!canManageUnit(context, permission, task)) throw outOfScope();
}

export async function updateTask(
  taskId: string,
  input: TaskFieldsInput & { approvalWorkflowId: string },
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.update");
  assertDateRange(input);

  await withLockedTask(taskId, context, async (tx, task) => {
    assertManages(context, "work.tasks.update", task);
    if (!taskCapabilities(task.status).editable) throw taskLocked();

    const unit = { departmentId: input.departmentId, teamId: input.teamId ?? null };
    if (!canManageUnit(context, "work.tasks.update", unit)) {
      throw outOfScope("คุณไม่มีสิทธิ์ย้ายงานไปยังหน่วยงานหรือทีมนี้");
    }
    await assertReferences(tx, context, input, task);

    const next = {
      title: input.title,
      description: input.description ?? null,
      departmentId: input.departmentId,
      teamId: input.teamId ?? null,
      projectId: input.projectId ?? null,
      approvalWorkflowId: input.approvalWorkflowId,
      priority: input.priority,
      startDate: input.startDate ?? null,
      dueDate: input.dueDate ?? null,
      minEvidenceCount: input.minEvidenceCount,
    };

    const changes = Object.fromEntries(
      (Object.keys(next) as Array<keyof typeof next>)
        .filter((key) => asText(task[key]) !== asText(next[key]))
        .map((key) => [key, { before: asText(task[key]), after: asText(next[key]) }]),
    );
    if (Object.keys(changes).length === 0) return;

    await tx.task.update({ where: { id: taskId }, data: next });
    await auditTask(tx, actor, "work.task.updated", taskId, changes);
  });
}

export async function publishTask(
  taskId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.update");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertManages(context, "work.tasks.update", task);
    if (task.status !== "DRAFT") throw invalidStatus();

    await changeStatus(tx, task, task.assignees.length > 0 ? "ASSIGNED" : "PENDING", actor);
  });
}

export async function setAssignees(
  taskId: string,
  input: AssigneeInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.assign");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertManages(context, "work.tasks.assign", task);
    if (!taskCapabilities(task.status).assignable) throw taskLocked();

    const next = normalizeAssignees(input);
    const started = !["DRAFT", "PENDING", "ASSIGNED"].includes(task.status);
    if (started && next.ids.length === 0) {
      throw invalid("PRIMARY_REQUIRED", "งานที่เริ่มแล้วต้องมีผู้รับผิดชอบหลักเสมอ");
    }

    const currentIds = task.assignees.map((row) => row.personnelId);
    const added = next.ids.filter((id) => !currentIds.includes(id));
    await assertAssignable(tx, context, task, added);

    // A role change closes the old row and opens a new one to keep history.
    const unchanged = task.assignees.filter(
      (row) =>
        next.ids.includes(row.personnelId) &&
        row.isPrimary === (row.personnelId === next.primaryId),
    );
    const closing = task.assignees.filter((row) => !unchanged.includes(row));
    const keptIds = unchanged.map((row) => row.personnelId);
    const opening = next.ids.filter((id) => !keptIds.includes(id));

    if (closing.length === 0 && opening.length === 0) return;

    await tx.taskAssignee.updateMany({
      where: { id: { in: closing.map((row) => row.id) } },
      data: { removedAt: new Date(), removedById: actor.actorUserId },
    });
    await tx.taskAssignee.createMany({
      data: opening.map((personnelId) => ({
        taskId,
        personnelId,
        isPrimary: personnelId === next.primaryId,
        assignedById: actor.actorUserId,
      })),
    });
    await auditTask(tx, actor, "work.task.assignees_changed", taskId, {
      before: currentIds,
      after: next.ids,
      primaryId: next.primaryId,
    });

    // A draft is announced when it is published.
    if (task.status !== "DRAFT") {
      await notifyTaskAssigned(tx, taskId, added, actor.actorUserId);
    }

    if (task.status === "PENDING" && next.ids.length > 0) {
      await changeStatus(tx, task, "ASSIGNED", actor);
    } else if (task.status === "ASSIGNED" && next.ids.length === 0) {
      await changeStatus(tx, task, "PENDING", actor);
    }
  });
}

export async function cancelTask(
  taskId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.update");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertManages(context, "work.tasks.update", task);
    if (!canTransition(task.status, "CANCELLED")) throw invalidStatus();
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการยกเลิก");

    await tx.taskApproval.updateMany({
      where: { taskId, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    await changeStatus(tx, task, "CANCELLED", actor, { note, data: { cancelledAt: new Date() } });
  });
}

export async function addDependency(
  taskId: string,
  dependsOnTaskId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.update");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertManages(context, "work.tasks.update", task);
    if (!taskCapabilities(task.status).editable) throw taskLocked();

    const target = await tx.task.findUnique({
      where: { id: dependsOnTaskId },
      include: { assignees: { where: { removedAt: null } } },
    });
    if (!target || !canViewTask(context, accessShape(target))) throw taskNotFound();

    // Serialises dependency edits so two requests cannot close a cycle together.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('work.task_dependencies'))`;
    const reachable = await tx.$queryRaw<Array<{ found: boolean }>>`
      WITH RECURSIVE chain(id) AS (
        SELECT ${dependsOnTaskId}::uuid
        UNION
        SELECT d.depends_on_task_id FROM task_dependencies d JOIN chain c ON d.task_id = c.id
      )
      SELECT EXISTS (SELECT 1 FROM chain WHERE id = ${taskId}::uuid) AS found`;
    if (reachable[0]?.found) {
      throw conflict("DEPENDENCY_CYCLE", "ไม่สามารถกำหนดงานที่ต้องทำก่อนแบบวนกลับ");
    }

    const created = await tx.taskDependency.createMany({
      data: { taskId, dependsOnTaskId },
      skipDuplicates: true,
    });
    if (created.count > 0) {
      await auditTask(tx, actor, "work.task.dependency_added", taskId, {
        dependsOnTaskId,
        taskNo: target.taskNo,
      });
    }
  });
}

export async function removeDependency(
  taskId: string,
  dependsOnTaskId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.update");

  await withLockedTask(taskId, context, async (tx, task) => {
    assertManages(context, "work.tasks.update", task);
    if (!taskCapabilities(task.status).editable) throw taskLocked();

    const removed = await tx.taskDependency.deleteMany({ where: { taskId, dependsOnTaskId } });
    if (removed.count > 0) {
      await auditTask(tx, actor, "work.task.dependency_removed", taskId, { dependsOnTaskId });
    }
  });
}
