import { NextResponse } from "next/server";
import { getHealthReport } from "@/services/health/health-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Liveness/readiness endpoint for Coolify and container health checks.
 * Returns 200 only when every dependency is reachable.
 */
export async function GET() {
  const report = await getHealthReport();

  return NextResponse.json(report, {
    status: report.status === "ok" ? 200 : 503,
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
