/**
 * The single report builder (ADR-0009 §6). Pages and exports call this with
 * filters parsed by the same schema, so they cannot disagree.
 */
import "server-only";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { executiveColumns, executiveRows } from "@/modules/dashboard/executive-report";
import { getExecutiveDashboard } from "@/modules/dashboard/executive-service";
import { listKpiResults } from "@/modules/kpi/query-service";
import { summarizeStatuses } from "@/modules/kpi/rules";
import { KPI_STATUS_LABELS } from "@/modules/kpi/labels";
import { canRunReport, REPORTS, type ReportKey } from "@/modules/reporting/definitions";
import {
  sortReportRows,
  type LabelledValue,
  type ReportColumn,
  type ReportRow,
  type ReportTable,
} from "@/modules/reporting/model";
import {
  resolveReportScope,
  unknownFilter,
  type ReportScope,
} from "@/modules/reporting/report-scope";
import type { ReportFilters } from "@/modules/reporting/schemas";
import {
  budgetColumns,
  budgetRows,
  fetchBudgetPlans,
  summarizePlans,
} from "@/modules/reporting/sources/budget";
import { kpiColumns, kpiRow } from "@/modules/reporting/sources/kpi";
import {
  fetchMaintenance,
  maintenanceColumns,
  maintenanceRow,
  summarizeMaintenance,
} from "@/modules/reporting/sources/maintenance";
import { fetchPersonnel, personnelColumns } from "@/modules/reporting/sources/personnel";
import {
  fetchTasks,
  summarizeTasks,
  taskColumns,
  taskRow,
} from "@/modules/reporting/sources/tasks";
import {
  fetchTickets,
  summarizeTickets,
  ticketColumns,
  ticketRow,
} from "@/modules/reporting/sources/tickets";
import type { WorkContext } from "@/modules/work-management/access";
import { denied, invalid } from "@/modules/work-management/errors";

interface Built {
  columns: ReportColumn[];
  rows: ReportRow[];
  summary: LabelledValue[];
  /** Filters beyond the fiscal year and unit. */
  filters?: LabelledValue[];
  /** Replaces the year and unit labels when the unit is narrowed further. */
  scopeLabels?: LabelledValue[];
}

interface BuildInput {
  filters: ReportFilters;
  scope: ReportScope;
  context: WorkContext;
  now: Date;
  today: Date;
}

const summary = (...entries: Array<[string, number | string | null]>): LabelledValue[] =>
  entries.map(([label, value]) => ({ label, value: value === null ? "—" : String(value) }));

const BUILDERS: Record<ReportKey, (input: BuildInput) => Promise<Built>> = {
  async tasks({ filters, scope, context, today }) {
    const records = await fetchTasks(scope, context, filters.status);
    const totals = summarizeTasks(records, today);
    return {
      columns: taskColumns,
      rows: records.map((record) => taskRow(record, today)),
      summary: summary(
        ["งานทั้งหมด", totals.total],
        ["เสร็จแล้ว", totals.completed],
        ["ยังไม่เสร็จ", totals.open],
        ["เกินกำหนด", totals.overdue],
        ["ยกเลิก", totals.cancelled],
      ),
    };
  },

  async tickets({ filters, scope, context, now }) {
    const records = await fetchTickets(scope, context, filters.status);
    const totals = summarizeTickets(records, now);
    return {
      columns: ticketColumns,
      rows: records.map((record) => ticketRow(record, now)),
      summary: summary(
        ["เรื่องทั้งหมด", totals.total],
        ["แก้ไขแล้ว", totals.resolved],
        ["ยังไม่แก้ไข", totals.open],
        ["เกิน SLA", totals.slaBreached],
        ["ความพึงพอใจเฉลี่ย", totals.satisfaction],
      ),
    };
  },

  async maintenance({ filters, scope, context, today }) {
    const records = await fetchMaintenance(scope, context, today, filters.status);
    const totals = summarizeMaintenance(records);
    return {
      columns: maintenanceColumns,
      rows: records.map(maintenanceRow),
      summary: summary(
        ["รอบทั้งหมด", totals.total],
        ["เสร็จตามกำหนด", totals.onTime],
        ["เสร็จล่าช้า", totals.late],
        ["ข้ามรอบ", totals.skipped],
        ["เกินกำหนด", totals.overdue],
        ["ยังไม่ครบกำหนด", totals.notYetDue],
      ),
    };
  },

  async budget({ scope, context }) {
    const plans = await fetchBudgetPlans(scope, context);
    const totals = summarizePlans(plans);
    return {
      columns: budgetColumns,
      rows: budgetRows(plans),
      summary: summary(
        ["จำนวนแผน", totals.planCount],
        ["วงเงินรวม", totals.total],
        ["จัดสรรรวม", totals.allocated],
        ["เบิกจ่ายรวม", totals.spent],
        ["คงเหลือรวม", totals.remaining],
      ),
    };
  },

  async personnel({ scope, context }) {
    const rows = await fetchPersonnel(scope, context);
    return { columns: personnelColumns, rows, summary: summary(["จำนวนบุคลากร", rows.length]) };
  },

  async kpi({ filters, context, today }) {
    const period = filters.periodId
      ? await prisma.kpiPeriod.findFirst({
          where: {
            id: filters.periodId,
            fiscalYearId: filters.fiscalYearId,
            status: { not: "DRAFT" },
          },
        })
      : null;
    if (filters.periodId && !period) throw unknownFilter("รอบ KPI");

    const results = await listKpiResults(
      {
        fiscalYearId: filters.fiscalYearId,
        periodId: filters.periodId,
        departmentId: filters.departmentId,
      },
      context,
      today,
    );
    const totals = summarizeStatuses(results.map((row) => row.status));
    return {
      columns: kpiColumns,
      rows: results.map(kpiRow),
      summary: summary(
        ["ตัวชี้วัดทั้งหมด", totals.total],
        ...(["ACHIEVED", "NEAR", "MISSED", "NO_DATA"] as const).map((status): [string, number] => [
          KPI_STATUS_LABELS[status],
          totals[status],
        ]),
      ),
      filters: period ? [{ label: "รอบ KPI", value: period.name }] : [],
    };
  },

  async executive({ filters, context, now }) {
    const data = await getExecutiveDashboard(filters, context, now);
    return {
      columns: executiveColumns,
      rows: executiveRows(data),
      summary: [],
      scopeLabels: data.labels,
    };
  },
};

function statusFilter(key: ReportKey, status: string | undefined): LabelledValue[] {
  if (!status) return [];
  const chosen = REPORTS[key].statuses?.find((option) => option.value === status);
  if (!chosen) throw invalid("INVALID_FILTER", "สถานะที่เลือกใช้กับรายงานนี้ไม่ได้");
  return [{ label: "สถานะ", value: chosen.label }];
}

export async function buildReport(
  key: ReportKey,
  filters: ReportFilters,
  context: WorkContext,
  now: Date = new Date(),
): Promise<ReportTable> {
  if (!canRunReport(context, key)) throw denied("FORBIDDEN", "คุณไม่มีสิทธิ์ดูรายงานนี้");

  const status = statusFilter(key, filters.status);
  const scope = await resolveReportScope(filters);
  const built = await BUILDERS[key]({
    filters,
    scope,
    context,
    now,
    today: todayInBangkok(now),
  });

  return {
    key,
    title: REPORTS[key].title,
    filters: [...(built.scopeLabels ?? scope.labels), ...status, ...(built.filters ?? [])],
    columns: built.columns,
    rows: sortReportRows(built.rows, built.columns, filters),
    summary: built.summary,
    generatedAt: now,
  };
}
