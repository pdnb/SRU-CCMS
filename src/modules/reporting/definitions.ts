/**
 * The report catalogue and who may run each report (ADR-0009 §6).
 * Pure, so pages and the navigation can use it.
 */
import { OCCURRENCE_LABELS } from "@/modules/calendar/labels";
import { TICKET_STATUS_LABELS } from "@/modules/helpdesk/labels";
import type { PermissionCode } from "@/modules/identity/permissions";
import { can, type WorkContext } from "@/modules/work-management/access";
import { TASK_STATUS_LABELS } from "@/modules/work-management/labels";

export const REPORT_KEYS = [
  "executive",
  "tasks",
  "tickets",
  "maintenance",
  "budget",
  "personnel",
  "kpi",
] as const;

export type ReportKey = (typeof REPORT_KEYS)[number];

export const isReportKey = (value: string): value is ReportKey =>
  (REPORT_KEYS as readonly string[]).includes(value);

const options = (labels: Readonly<Record<string, string>>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

interface ReportDefinition {
  title: string;
  description: string;
  /** Every one of these is required. */
  requires: readonly PermissionCode[];
  /** And at least one of these, when listed. */
  anyOf?: readonly PermissionCode[];
  statuses?: ReadonlyArray<{ value: string; label: string }>;
  /** Offers a KPI period filter. */
  periods?: boolean;
}

const OPERATIONAL = "reports.operational.view";

export const REPORTS: Readonly<Record<ReportKey, ReportDefinition>> = {
  executive: {
    title: "รายงานผู้บริหาร",
    description: "ตัวเลขชุดเดียวกับแดชบอร์ดผู้บริหาร",
    requires: ["reports.executive.view"],
  },
  tasks: {
    title: "รายงานงานและภารกิจ",
    description: "งานที่กำหนดส่งในปีงบประมาณ (งานไม่มีกำหนดใช้วันที่สร้าง)",
    requires: [OPERATIONAL, "work.tasks.read"],
    statuses: options(TASK_STATUS_LABELS),
  },
  tickets: {
    title: "รายงานบริการไอที",
    description: "เรื่องแจ้งบริการที่แจ้งในปีงบประมาณ",
    requires: [OPERATIONAL, "helpdesk.tickets.read"],
    statuses: options(TICKET_STATUS_LABELS),
  },
  maintenance: {
    title: "รายงานบำรุงรักษาเชิงป้องกัน",
    description: "รอบบำรุงรักษาที่ครบกำหนดในปีงบประมาณ",
    requires: [OPERATIONAL, "maintenance.schedules.read"],
    statuses: options(OCCURRENCE_LABELS),
  },
  budget: {
    title: "รายงานงบประมาณ",
    description: "รายการของแผนที่เปิดใช้งานหรือปิดแล้วในปีงบประมาณ",
    requires: [OPERATIONAL, "budget.plans.read"],
  },
  personnel: {
    title: "รายงานผลงานบุคลากร",
    description: "งานที่เสร็จ เรื่องบริการที่แก้ และภาระงานที่รับรองในปีงบประมาณ",
    requires: [OPERATIONAL],
    anyOf: ["work.tasks.read", "workload.records.read"],
  },
  kpi: {
    title: "รายงานตัวชี้วัด (KPI)",
    description: "ค่าเป้าหมายและผลของรอบ KPI ในปีงบประมาณ",
    requires: ["kpi.reports.read"],
    periods: true,
  },
};

export function canRunReport(context: WorkContext, key: ReportKey): boolean {
  const { requires, anyOf } = REPORTS[key];
  return (
    requires.every((permission) => can(context, permission)) &&
    (!anyOf || anyOf.some((permission) => can(context, permission)))
  );
}
