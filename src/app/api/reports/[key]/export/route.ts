import { apiJsonError } from "@/lib/http/api";
import { fileDownload } from "@/lib/http/download";
import { getRequestMeta } from "@/lib/http/request";
import { isReportKey } from "@/modules/reporting/definitions";
import { exportReport, isExportFormat } from "@/modules/reporting/export-service";
import { parseReportFilters } from "@/modules/reporting/schemas";
import { requireApiUser } from "@/modules/work-management/api-access";
import { invalid, missing } from "@/modules/work-management/errors";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One value per filter: a repeated one would make the request ambiguous. */
function singleQuery(url: string): Record<string, string> {
  const params = new URL(url).searchParams;
  const entries = [...params];
  if (new Set(entries.map(([name]) => name)).size !== entries.length) {
    throw invalid("VALIDATION_ERROR", "ตัวกรองรายงานซ้ำกัน");
  }
  return Object.fromEntries(entries);
}

/** Same filters and builder as the report page; authorization is in the service. */
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    const access = await requireApiUser();

    const { key } = await params;
    if (!isReportKey(key)) throw missing("REPORT_NOT_FOUND", "ไม่พบรายงานที่ระบุ");
    const { format = "", ...query } = singleQuery(request.url);
    if (!isExportFormat(format)) {
      throw invalid("INVALID_FORMAT", "รูปแบบไฟล์ต้องเป็น xlsx หรือ pdf");
    }
    const meta = await getRequestMeta();
    const file = await exportReport(
      key,
      format,
      parseReportFilters(query),
      { actorUserId: access.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      await loadWorkContext(access.id),
    );

    return fileDownload({
      fileName: file.filename,
      mimeType: file.contentType,
      bytes: file.bytes,
    });
  } catch (error) {
    return apiJsonError(error);
  }
}
