import "server-only";
import { formatThaiDate } from "@/lib/datetime/format";
import { OCCURRENCE_LABELS } from "@/modules/calendar/labels";
import { listOccurrences } from "@/modules/calendar/maintenance-schedule-service";
import type { Occurrence } from "@/modules/calendar/occurrence-query";
import type { ReportColumn } from "@/modules/reporting/model";
import type { ReportScope } from "@/modules/reporting/report-scope";
import type { WorkContext } from "@/modules/work-management/access";

export async function fetchMaintenance(
  scope: ReportScope,
  context: WorkContext,
  today: Date,
  state?: string,
) {
  const rows = await listOccurrences(
    {
      from: scope.window.dates.gte,
      to: scope.window.dates.lte,
      departmentIds: scope.departmentIds ?? undefined,
    },
    context,
    today,
  );
  return state ? rows.filter((row) => row.state === state) : rows;
}

export function summarizeMaintenance(records: readonly Occurrence[]) {
  const count = (state: Occurrence["state"]) =>
    records.filter((record) => record.state === state).length;

  return {
    total: records.length,
    onTime: count("COMPLETED_ON_TIME"),
    late: count("COMPLETED_LATE"),
    skipped: count("SKIPPED"),
    overdue: count("OVERDUE"),
    notYetDue: count("DUE") + count("UPCOMING"),
  };
}

export const maintenanceColumns: ReportColumn[] = [
  { key: "scheduleNo", title: "เลขที่แผน", type: "text", weight: 1.4 },
  { key: "title", title: "แผนบำรุงรักษา", type: "text", weight: 2.5 },
  { key: "target", title: "ทรัพย์สิน/ระบบ", type: "text", weight: 2.2 },
  { key: "department", title: "หน่วยงาน", type: "text", weight: 1.5 },
  { key: "assignee", title: "ผู้รับผิดชอบ", type: "text", weight: 1.4 },
  { key: "dueDate", title: "ครบกำหนด", type: "text", weight: 1.1, sortKey: "dueDateKey" },
  { key: "completedOn", title: "วันที่เสร็จ", type: "text", weight: 1.1, sortKey: "completedKey" },
  { key: "state", title: "ผล", type: "text", weight: 1.2 },
];

export function maintenanceRow(record: Occurrence) {
  return {
    scheduleNo: record.scheduleNo,
    title: record.title,
    target: record.targetName,
    department: record.departmentName,
    assignee: record.assigneeName,
    dueDate: formatThaiDate(record.dueDate),
    dueDateKey: record.dueDate.toISOString(),
    completedOn: record.completedOn ? formatThaiDate(record.completedOn) : null,
    completedKey: record.completedOn?.toISOString() ?? null,
    state: OCCURRENCE_LABELS[record.state],
  };
}
