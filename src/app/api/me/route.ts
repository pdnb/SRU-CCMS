import { NextResponse } from "next/server";
import { apiJsonError, NO_STORE } from "@/lib/http/api";
import { requireAuth } from "@/modules/identity/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Returns the authenticated user's authorization snapshot. Protected: returns
 * 401 without a valid session, proving server-side authorization on the API
 * surface (not only on pages).
 */
export async function GET() {
  try {
    const access = await requireAuth();

    return NextResponse.json(
      {
        user: {
          id: access.id,
          username: access.username,
          email: access.email,
          displayName: access.displayName,
          roles: access.roles,
          permissions: access.permissions,
          scope: access.scope,
          mustChangePassword: access.mustChangePassword,
        },
      },
      { headers: { "Cache-Control": NO_STORE } },
    );
  } catch (error) {
    return apiJsonError(error);
  }
}
