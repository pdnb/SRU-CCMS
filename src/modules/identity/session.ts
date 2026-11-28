import "server-only";
import { AppError } from "@/lib/errors/app-error";
import { auth } from "@/lib/auth/auth";
import type { PermissionCode } from "@/modules/identity/permissions";
import { hasAnyPermission, hasPermission } from "@/modules/identity/permissions";
import { loadUserAccess } from "@/modules/identity/user-access-service";
import type { UserAccess } from "@/modules/identity/access";

/**
 * Resolves the current request's authorization snapshot.
 *
 * The JWT only carries the user id and a session version. Roles, permissions and
 * account status are always re-read from the database, so a revoked session,
 * deactivated account or changed role takes effect on the very next request —
 * no client-provided claim is ever trusted.
 */
export async function getSessionAccess(): Promise<UserAccess | null> {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const access = await loadUserAccess(userId);

  if (!access || access.status !== "ACTIVE") {
    return null;
  }

  if (access.sessionVersion !== session.user.sessionVersion) {
    return null;
  }

  return access;
}

export async function requireAuth(): Promise<UserAccess> {
  const access = await getSessionAccess();

  if (!access) {
    throw new AppError("กรุณาเข้าสู่ระบบ", { code: "UNAUTHENTICATED", httpStatus: 401 });
  }

  return access;
}

export async function requirePermission(code: PermissionCode | string): Promise<UserAccess> {
  const access = await requireAuth();

  if (!hasPermission(access.permissions, code)) {
    throw new AppError("คุณไม่มีสิทธิ์ดำเนินการนี้", { code: "FORBIDDEN", httpStatus: 403 });
  }

  return access;
}

export async function requireAnyPermission(
  codes: readonly (PermissionCode | string)[],
): Promise<UserAccess> {
  const access = await requireAuth();

  if (!hasAnyPermission(access.permissions, codes)) {
    throw new AppError("คุณไม่มีสิทธิ์ดำเนินการนี้", { code: "FORBIDDEN", httpStatus: 403 });
  }

  return access;
}

export function can(access: UserAccess | null, code: PermissionCode | string): boolean {
  return access !== null && hasPermission(access.permissions, code);
}
