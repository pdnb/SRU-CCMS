import { NextResponse } from "next/server";
import { apiJsonError, NO_STORE } from "@/lib/http/api";
import { requirePermission } from "@/modules/identity/session";
import { userListQuerySchema } from "@/modules/identity/schemas";
import { listUsers } from "@/modules/identity/user-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Protected user listing API. Demonstrates that unauthorized callers (no valid
 * session, or a session without `system.users.read`) receive 401/403 — never
 * user data.
 */
export async function GET(request: Request) {
  try {
    await requirePermission("system.users.read");

    const url = new URL(request.url);
    const parsed = userListQuerySchema.safeParse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      roleCode: url.searchParams.get("roleCode") ?? undefined,
    });

    const query = parsed.success
      ? parsed.data
      : { page: 1, pageSize: 20, q: "", status: "ALL" as const, roleCode: undefined };

    const result = await listUsers(query);

    return NextResponse.json(result, { headers: { "Cache-Control": NO_STORE } });
  } catch (error) {
    return apiJsonError(error);
  }
}
