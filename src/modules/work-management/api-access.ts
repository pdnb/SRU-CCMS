import "server-only";
import { AppError } from "@/lib/errors/app-error";
import { requireAuth } from "@/modules/identity/session";

/**
 * API requests skip the proxy's forced password change redirect, so Route
 * Handlers enforce it here.
 */
export async function requireApiUser() {
  const access = await requireAuth();

  if (access.mustChangePassword) {
    throw new AppError("กรุณาเปลี่ยนรหัสผ่านก่อนใช้งาน", {
      code: "PASSWORD_CHANGE_REQUIRED",
      httpStatus: 403,
    });
  }

  return access;
}
