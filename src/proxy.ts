import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";
import { requiredPagePermission } from "@/config/route-permissions";
import {
  hasAnyPermission,
  hasPermission,
  type PermissionCode,
} from "@/modules/identity/permissions";

/**
 * Next.js 16 Proxy (formerly middleware).
 *
 * Responsibilities:
 * 1. Apply a per-request nonce-based Content-Security-Policy in production.
 * 2. Block unauthenticated access to protected pages (redirect to /login) and
 *    protected APIs (401 JSON) before any application code runs.
 * 3. Perform a fast, token-claim-based authorization check so unauthorized users
 *    get a proper 307/403 response instead of a streamed client-side redirect.
 *
 * The page/Server Action/Route Handler guards remain the authoritative check:
 * they re-read roles, permissions and session version from the database on
 * every request. The proxy only ever denies early using the signed JWT.
 */

const PUBLIC_PATHS = new Set([
  "/login",
  "/forgot-password",
  "/reset-password",
  "/forbidden",
  "/api/health",
  // Authenticated by the monitoring token inside the handler.
  "/api/ops/status",
]);

const API_PERMISSIONS: ReadonlyArray<readonly [RegExp, PermissionCode]> = [
  [/^\/api\/system\/users(?:\/|$)/, "system.users.read"],
  [/^\/api\/system\/roles(?:\/|$)/, "system.roles.read"],
  [/^\/api\/system\/audit-logs(?:\/|$)/, "system.audit.read"],
  [/^\/api\/tasks(?:\/|$)/, "work.tasks.read"],
  [/^\/api\/attachments(?:\/|$)/, "work.tasks.read"],
];

const isProduction = process.env.NODE_ENV === "production";

function isPublicPath(pathname: string): boolean {
  return (
    PUBLIC_PATHS.has(pathname) ||
    pathname.startsWith("/api/auth/") ||
    // Authenticated by bearer token inside each handler; cookies play no part.
    pathname.startsWith("/api/v1/")
  );
}

function buildCsp(nonce: string): string {
  const scriptSrc = isProduction
    ? `'self' 'nonce-${nonce}' 'strict-dynamic'`
    : `'self' 'unsafe-inline' 'unsafe-eval'`;

  const connectSrc = isProduction ? "'self'" : "'self' ws: wss:";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    // Ant Design injects runtime <style> tags; nonce support for CSS-in-JS is
    // tracked for Phase 8 hardening.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    "font-src 'self' data:",
    `connect-src ${connectSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    ...(isProduction ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

function withSecurityHeaders(response: NextResponse, csp: string): NextResponse {
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export default async function proxy(request: NextRequest): Promise<NextResponse> {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);
  const { pathname, search } = request.nextUrl;

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-pathname", pathname);
  requestHeaders.set("Content-Security-Policy", csp);

  const next = (): NextResponse =>
    withSecurityHeaders(NextResponse.next({ request: { headers: requestHeaders } }), csp);

  if (isPublicPath(pathname)) {
    return next();
  }

  const secret = process.env.AUTH_SECRET;
  const secureCookie = isProduction;
  const cookieName = secureCookie ? "__Secure-authjs.session-token" : "authjs.session-token";

  let token: Awaited<ReturnType<typeof getToken>> = null;

  if (secret) {
    try {
      token = await getToken({
        req: request,
        secret,
        salt: cookieName,
        cookieName,
        secureCookie,
      });
    } catch {
      token = null;
    }
  }

  if (token?.sub) {
    const permissions = Array.isArray(token.permissions) ? (token.permissions as string[]) : [];

    if (pathname.startsWith("/api/")) {
      const required = API_PERMISSIONS.find(([pattern]) => pattern.test(pathname))?.[1];

      if (required && !hasPermission(permissions, required)) {
        return withSecurityHeaders(
          NextResponse.json(
            {
              error: {
                code: "FORBIDDEN",
                message: "คุณไม่มีสิทธิ์ดำเนินการนี้",
              },
            },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          ),
          csp,
        );
      }

      return next();
    }

    // Accounts that must change their password may only reach their profile.
    if (token.mustChangePassword && pathname !== "/profile" && pathname !== "/forbidden") {
      const profileUrl = request.nextUrl.clone();
      profileUrl.pathname = "/profile";
      profileUrl.search = "?mustChange=1";
      return withSecurityHeaders(NextResponse.redirect(profileUrl, 307), csp);
    }

    const required = requiredPagePermission(pathname);

    if (required && !hasAnyPermission(permissions, [required].flat())) {
      const forbiddenUrl = request.nextUrl.clone();
      forbiddenUrl.pathname = "/forbidden";
      forbiddenUrl.search = "";
      return withSecurityHeaders(NextResponse.redirect(forbiddenUrl, 307), csp);
    }

    return next();
  }

  if (pathname.startsWith("/api/")) {
    return withSecurityHeaders(
      NextResponse.json(
        {
          error: {
            code: "UNAUTHENTICATED",
            message: "กรุณาเข้าสู่ระบบ",
          },
        },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
      csp,
    );
  }

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);

  return withSecurityHeaders(NextResponse.redirect(loginUrl, 307), csp);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?|txt)$).*)",
  ],
};
