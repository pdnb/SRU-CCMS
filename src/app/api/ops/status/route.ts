import { NextResponse } from "next/server";
import { apiJsonError, NO_STORE } from "@/lib/http/api";
import { requireMonitorToken } from "@/modules/ops/monitor-auth";
import { getOpsStatus } from "@/modules/ops/status-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Monitoring endpoint for an external uptime monitor. Answers 503 while there is
 * a critical alert. Separate from `/api/health`, which decides whether the
 * container is restarted.
 */
export async function GET(request: Request) {
  try {
    await requireMonitorToken(request);
    const report = await getOpsStatus();

    return NextResponse.json(report, {
      status: report.status === "critical" ? 503 : 200,
      headers: { "Cache-Control": NO_STORE },
    });
  } catch (error) {
    return apiJsonError(error);
  }
}
