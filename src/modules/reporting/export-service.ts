import "server-only";
import { prisma } from "@/lib/db/prisma";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";
import type { ReportKey } from "@/modules/reporting/definitions";
import { requireExportableSize } from "@/modules/reporting/export/limits";
import { renderPdf } from "@/modules/reporting/export/pdf";
import { renderXlsx } from "@/modules/reporting/export/xlsx";
import { buildReport } from "@/modules/reporting/report-service";
import type { ReportFilters } from "@/modules/reporting/schemas";
import type { WorkContext } from "@/modules/work-management/access";
import { requireCan } from "@/modules/work-management/errors";

export const EXPORT_FORMATS = {
  xlsx: {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    render: renderXlsx,
  },
  pdf: { contentType: "application/pdf", render: renderPdf },
} as const;

export type ExportFormat = keyof typeof EXPORT_FORMATS;

export const isExportFormat = (value: string): value is ExportFormat =>
  Object.hasOwn(EXPORT_FORMATS, value);

export async function exportReport(
  key: ReportKey,
  format: ExportFormat,
  filters: ReportFilters,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
) {
  requireCan(context, "reports.export");
  const table = await buildReport(key, filters, context, now);
  requireExportableSize(table.rows.length);

  const { contentType, render } = EXPORT_FORMATS[format];
  const bytes = await render(table);
  const { year } = await prisma.fiscalYear.findUniqueOrThrow({
    where: { id: filters.fiscalYearId },
    select: { year: true },
  });
  // Recorded before the file leaves: an export without a trace must not happen.
  await writeAudit({
    actorUserId: actor.actorUserId,
    action: "report.exported",
    entityType: "report",
    changes: { report: key, format, rowCount: table.rows.length, filters: { ...filters } },
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
  });

  return { bytes, contentType, filename: `sru-ccms-${key}-${year}.${format}` };
}
