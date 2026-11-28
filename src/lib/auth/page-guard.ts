import "server-only";
import { redirect } from "next/navigation";
import { getSessionAccess } from "@/modules/identity/session";
import {
  hasAnyPermission,
  hasPermission,
  type PermissionCode,
} from "@/modules/identity/permissions";
import type { UserAccess } from "@/modules/identity/access";

/**
 * Page-level guards. Authorization failures redirect instead of throwing so the
 * user gets a usable screen; the same rules are enforced again by every Server
 * Action and Route Handler that mutates data.
 */
export async function requirePageUser(callbackUrl = "/dashboard"): Promise<UserAccess> {
  const access = await getSessionAccess();

  if (!access) {
    redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  }

  return access;
}

export async function requirePagePermission(
  code: PermissionCode,
  callbackUrl: string,
): Promise<UserAccess> {
  const access = await requirePageUser(callbackUrl);

  if (!hasPermission(access.permissions, code)) {
    redirect("/forbidden");
  }

  return access;
}

export async function requireAnyPagePermission(
  codes: readonly PermissionCode[],
  callbackUrl: string,
): Promise<UserAccess> {
  const access = await requirePageUser(callbackUrl);

  if (!hasAnyPermission(access.permissions, codes)) {
    redirect("/forbidden");
  }

  return access;
}

export async function redirectIfAuthenticated(): Promise<void> {
  const access = await getSessionAccess();

  if (access) {
    redirect("/dashboard");
  }
}
