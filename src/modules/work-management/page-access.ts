import "server-only";
import { requirePagePermission } from "@/lib/auth/page-guard";
import type { PermissionCode } from "@/modules/identity/permissions";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

/** Page guard plus the data-scope context every work page needs. */
export async function requireWorkPage(permission: PermissionCode, path: string) {
  const access = await requirePagePermission(permission, path);
  return { access, context: await loadWorkContext(access.id) };
}
