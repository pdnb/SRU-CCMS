/** Fixtures for Phase 7, built on the Phase 6 world (fiscal year 2569). */
import { prisma } from "@/lib/db/prisma";
import { createPhase6World, day, type Phase6World } from "./phase6";
import { makeUser, type Member } from "./work";

export { as, day, TODAY, makeCustomUser } from "./phase6";
export { actorOf, makeUser, resetDatabaseRows } from "./work";

/** An instant given as Bangkok wall-clock time. */
export const bkk = (value: string): Date => new Date(`${value}+07:00`);

/** Noon on `TODAY` in Bangkok. */
export const NOW = bkk("2026-03-15T12:00:00");

export interface Phase7World extends Phase6World {
  /** Asset of department A. */
  asset: string;
  /** Infrastructure system of department B. */
  system: string;
  kpiCategory: string;
  /** Manual KPI, higher is better. */
  manualKpi: string;
  /** Automatic KPI: task on-time rate. */
  onTimeKpi: string;
  /** Open KPI period 1 Oct 2025 – 31 Mar 2026. */
  kpiPeriod: string;
  requester: Member;
}

export async function createPhase7World(
  options: Parameters<typeof createPhase6World>[0] = {},
): Promise<Phase7World> {
  const world = await createPhase6World(options);

  const category = await prisma.assetCategory.create({
    data: { code: "COMPUTER", name: "คอมพิวเตอร์" },
  });
  const asset = await prisma.asset.create({
    data: {
      assetCode: "AST-2569-000001",
      name: "เครื่องแม่ข่ายสำรอง",
      categoryId: category.id,
      departmentId: world.departmentA,
      status: "IN_USE",
      createdById: world.admin,
    },
  });
  const system = await prisma.infrastructureSystem.create({
    data: {
      code: "CORE_SW",
      name: "สวิตช์หลัก",
      type: "NETWORK_EQUIPMENT",
      departmentId: world.departmentB,
    },
  });

  const kpiCategory = await prisma.kpiCategory.create({
    data: { code: "SERVICE", name: "ด้านบริการ" },
  });
  const [manualKpi, onTimeKpi] = await Promise.all(
    [
      { code: "KPI_UPTIME", name: "ความพร้อมใช้ของบริการ", dataSource: "MANUAL" as const },
      { code: "KPI_ONTIME", name: "งานเสร็จตรงเวลา", dataSource: "TASK_ON_TIME_RATE" as const },
    ].map((data) =>
      prisma.kpiDefinition.create({
        data: {
          ...data,
          categoryId: kpiCategory.id,
          unitName: "ร้อยละ",
          direction: "HIGHER_IS_BETTER",
        },
      }),
    ),
  );
  const kpiPeriod = await prisma.kpiPeriod.create({
    data: {
      code: "KPI69_H1",
      name: "ครึ่งปีแรก 2569",
      fiscalYearId: world.fiscalYear,
      startDate: options.fiscalYear?.startDate ?? day("2025-10-01"),
      endDate: options.fiscalYear?.endDate ?? day("2026-03-31"),
      status: "OPEN",
    },
  });

  return {
    ...world,
    asset: asset.id,
    system: system.id,
    kpiCategory: kpiCategory.id,
    manualKpi: manualKpi!.id,
    onTimeKpi: onTimeKpi!.id,
    kpiPeriod: kpiPeriod.id,
    requester: await makeUser([["SERVICE_USER", "SELF"]]),
  };
}

let taskSequence = 0;

export interface TaskSeed {
  due?: string;
  /** Bangkok wall-clock completion time; makes the task COMPLETED. */
  completed?: string;
  status?: "DRAFT" | "ASSIGNED" | "IN_PROGRESS" | "CANCELLED";
  departmentId?: string;
  created?: string;
  assignee?: string;
}

/** Writes a task row directly: reports and KPIs only read stored records. */
export async function seedTask(world: Phase7World, seed: TaskSeed = {}) {
  taskSequence += 1;
  const status = seed.completed ? "COMPLETED" : (seed.status ?? "IN_PROGRESS");

  return prisma.task.create({
    data: {
      taskNo: `T7-${String(taskSequence).padStart(4, "0")}`,
      title: `งานทดสอบ ${taskSequence}`,
      departmentId: seed.departmentId ?? world.departmentA,
      approvalWorkflowId: world.workflowId,
      status,
      progress: status === "COMPLETED" ? 100 : 0,
      dueDate: seed.due ? day(seed.due) : null,
      completedAt: seed.completed ? bkk(seed.completed) : null,
      completedById: seed.completed ? world.admin : null,
      cancelledAt: status === "CANCELLED" ? NOW : null,
      createdAt: bkk(seed.created ?? "2025-11-01T09:00:00"),
      createdById: world.admin,
      assignees: seed.assignee
        ? {
            create: {
              personnelId: seed.assignee,
              isPrimary: true,
              assignedById: world.admin,
            },
          }
        : undefined,
    },
  });
}

export interface TicketSeed {
  created?: string;
  /** SLA resolution deadline, Bangkok wall-clock. */
  due?: string;
  resolved?: string;
  /** Closed with a requester rating. */
  rating?: number;
  cancelled?: boolean;
  departmentId?: string;
}

let ticketSequence = 0;

export async function seedTicket(world: Phase7World, seed: TicketSeed = {}) {
  ticketSequence += 1;
  const departmentId = seed.departmentId ?? world.departmentA;
  const category = await prisma.ticketCategory.upsert({
    where: { code: "GENERAL" },
    update: {},
    create: { code: "GENERAL", name: "ทั่วไป", departmentId: world.departmentA },
  });
  const resolvedAt = seed.resolved ? bkk(seed.resolved) : null;
  const closed = seed.rating !== undefined;
  const status = seed.cancelled
    ? "CANCELLED"
    : closed
      ? "CLOSED"
      : resolvedAt
        ? "RESOLVED"
        : "IN_PROGRESS";

  return prisma.ticket.create({
    data: {
      ticketNo: `K7-${String(ticketSequence).padStart(4, "0")}`,
      title: `เรื่องทดสอบ ${ticketSequence}`,
      description: "รายละเอียด",
      categoryId: category.id,
      departmentId,
      requesterId: world.requester.userId,
      status,
      createdAt: bkk(seed.created ?? "2025-11-01T09:00:00"),
      resolutionDueAt: seed.due ? bkk(seed.due) : null,
      resolvedAt,
      resolvedById: resolvedAt ? world.admin : null,
      resolution: resolvedAt ? "แก้ไขแล้ว" : null,
      closedAt: closed ? resolvedAt : null,
      closedById: closed ? world.requester.userId : null,
      satisfactionRating: seed.rating ?? null,
      cancelledAt: seed.cancelled ? NOW : null,
    },
  });
}
