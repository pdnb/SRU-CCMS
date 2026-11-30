/**
 * Executive dashboard (ADR-0009 §7). Each section appears only when the viewer
 * may read that module, counts only records visible there, and uses the same
 * fetch and summary functions as the matching report.
 */
import "server-only";
import { AssetStatus } from "@/generated/prisma/enums";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { visibleAssetWhere } from "@/modules/asset-management/access";
import { displayNameOf } from "@/modules/identity/access";
import { visibleIncidentWhere } from "@/modules/infrastructure/incident-access";
import { listKpiResults } from "@/modules/kpi/query-service";
import { summarizeStatuses } from "@/modules/kpi/rules";
import { visibleRecordWhere } from "@/modules/personnel-workload/access";
import { sumMoney } from "@/modules/project-budget/rules";
import { inUnit, resolveReportScope, type ReportScope } from "@/modules/reporting/report-scope";
import type { ReportFilters } from "@/modules/reporting/schemas";
import { fetchBudgetPlans, summarizePlans } from "@/modules/reporting/sources/budget";
import { fetchMaintenance, summarizeMaintenance } from "@/modules/reporting/sources/maintenance";
import { fetchTasks, summarizeTasks, tasksOfYear } from "@/modules/reporting/sources/tasks";
import { fetchTickets, summarizeTickets } from "@/modules/reporting/sources/tickets";
import {
  can,
  scopeFor,
  visibleTaskWhere,
  type WorkContext,
} from "@/modules/work-management/access";
import { outOfScope, requireCan } from "@/modules/work-management/errors";
import { isOverdue } from "@/modules/work-management/task-lifecycle";
import { userName } from "@/modules/work-management/task-query-service";

const VIEW = "reports.executive.view";
const LIST_SIZE = 5;
const ACTIVITY_SIZE = 10;

/** The unit the dashboard covers; a department scope never reaches outside itself. */
async function dashboardScope(filters: ReportFilters, context: WorkContext): Promise<ReportScope> {
  requireCan(context, VIEW);
  const authority = scopeFor(context, VIEW);
  if (authority !== "ALL" && authority !== "DEPARTMENT") {
    throw outOfScope("แดชบอร์ดผู้บริหารต้องใช้ขอบเขตข้อมูลระดับหน่วยงานหรือทั้งระบบ");
  }
  if (
    authority === "DEPARTMENT" &&
    filters.departmentId &&
    !context.departmentIds.includes(filters.departmentId)
  ) {
    throw outOfScope("หน่วยงานนี้อยู่นอกขอบเขตข้อมูลของคุณ");
  }

  const scope = await resolveReportScope(filters);
  if (authority === "ALL" || filters.departmentId) return scope;

  return {
    ...scope,
    departmentIds: [...context.departmentIds],
    labels: [scope.labels[0]!, { label: "หน่วยงาน", value: "หน่วยงานในขอบเขตของคุณ" }],
  };
}

async function taskSection(scope: ReportScope, context: WorkContext, today: Date) {
  const records = await fetchTasks(scope, context);
  const [activity] = await Promise.all([
    prisma.taskStatusHistory.findMany({
      where: {
        createdAt: scope.window.instants,
        task: { AND: [visibleTaskWhere(context), tasksOfYear(scope)] },
      },
      include: { actor: userName, task: { select: { id: true, taskNo: true, title: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: ACTIVITY_SIZE,
    }),
  ]);

  return {
    summary: summarizeTasks(records, today),
    overdue: records
      .filter((record) => isOverdue(record, today))
      .slice(0, LIST_SIZE)
      .map((record) => ({
        id: record.id,
        taskNo: record.taskNo,
        title: record.title,
        departmentName: record.department.name,
        dueDate: record.dueDate!,
      })),
    activity: activity.map((row) => ({
      id: row.id,
      taskId: row.task.id,
      taskNo: row.task.taskNo,
      title: row.task.title,
      toStatus: row.toStatus,
      actorName: displayNameOf(row.actor),
      at: row.createdAt,
    })),
  };
}

/** A snapshot of today: assets are not tied to a fiscal year. */
async function assetSection(scope: ReportScope, context: WorkContext) {
  const groups = await prisma.asset.groupBy({
    by: ["status"],
    where: { AND: [visibleAssetWhere(context), inUnit(scope.departmentIds)] },
    _count: { _all: true },
  });
  const byStatus = Object.fromEntries(
    Object.values(AssetStatus).map((status) => [status, 0]),
  ) as Record<AssetStatus, number>;
  for (const group of groups) byStatus[group.status] = group._count._all;

  return { total: Object.values(byStatus).reduce((sum, value) => sum + value, 0), byStatus };
}

async function incidentSection(scope: ReportScope, context: WorkContext) {
  const rows = await prisma.infrastructureIncident.findMany({
    where: {
      AND: [
        visibleIncidentWhere(context),
        { occurredAt: scope.window.instants },
        scope.departmentIds ? { system: inUnit(scope.departmentIds) } : {},
      ],
    },
    select: { status: true },
  });
  return {
    total: rows.length,
    /** Not yet closed or cancelled. */
    open: rows.filter((row) => !["CLOSED", "CANCELLED"].includes(row.status)).length,
  };
}

async function workloadSection(scope: ReportScope, context: WorkContext) {
  const rows = await prisma.workloadRecord.findMany({
    where: {
      AND: [
        visibleRecordWhere(context),
        {
          ...inUnit(scope.departmentIds),
          status: "VERIFIED",
          period: { fiscalYearId: scope.fiscalYear.id },
        },
      ],
    },
    select: { totalScore: true, personnelId: true },
  });
  return {
    verifiedCount: rows.length,
    verifiedScore: sumMoney(rows.map((row) => row.totalScore.toFixed(2))),
    personCount: new Set(rows.map((row) => row.personnelId)).size,
  };
}

export async function getExecutiveDashboard(
  filters: ReportFilters,
  context: WorkContext,
  now: Date = new Date(),
) {
  const scope = await dashboardScope(filters, context);
  const today = todayInBangkok(now);
  const when = async <T>(allowed: boolean, load: () => Promise<T>): Promise<T | null> =>
    allowed ? load() : null;

  // Sections run one after another to leave the connection pool for other requests.
  const tasks = await when(can(context, "work.tasks.read"), () =>
    taskSection(scope, context, today),
  );
  const tickets = await when(can(context, "helpdesk.tickets.read"), async () =>
    summarizeTickets(await fetchTickets(scope, context), now),
  );
  const maintenance = await when(can(context, "maintenance.schedules.read"), async () =>
    summarizeMaintenance(await fetchMaintenance(scope, context, today)),
  );
  const incidents = await when(can(context, "infrastructure.systems.read"), () =>
    incidentSection(scope, context),
  );
  const assets = await when(can(context, "assets.registry.read"), () =>
    assetSection(scope, context),
  );
  const budget = await when(can(context, "budget.plans.read"), async () =>
    summarizePlans(await fetchBudgetPlans(scope, context)),
  );
  const workload = await when(can(context, "workload.records.read"), () =>
    workloadSection(scope, context),
  );
  const kpi = await when(can(context, "kpi.reports.read"), async () => {
    const rows = await listKpiResults(
      { fiscalYearId: filters.fiscalYearId, departmentId: filters.departmentId },
      context,
      today,
    );
    return { summary: summarizeStatuses(rows.map((row) => row.status)), rows };
  });

  return {
    fiscalYear: scope.fiscalYear,
    labels: scope.labels,
    generatedAt: now,
    tasks: tasks?.summary ?? null,
    overdueTasks: tasks?.overdue ?? [],
    recentActivity: tasks?.activity ?? [],
    tickets,
    maintenance,
    incidents,
    assets,
    budget,
    workload,
    kpi,
  };
}

export type ExecutiveDashboard = Awaited<ReturnType<typeof getExecutiveDashboard>>;
