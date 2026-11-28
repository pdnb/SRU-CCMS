import "server-only";
import { headers } from "next/headers";

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export function getClientIpFromHeaders(headerBag: Headers): string | null {
  const forwarded = headerBag.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = headerBag.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return null;
}

/**
 * Request metadata for audit/login records. Only trusted reverse-proxy headers
 * are read; configure Coolify/Traefik to overwrite client-supplied values.
 */
export async function getRequestMeta(): Promise<RequestMeta> {
  try {
    const headerBag = await headers();

    return {
      ipAddress: getClientIpFromHeaders(headerBag),
      userAgent: headerBag.get("user-agent")?.slice(0, 512) ?? null,
    };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}
