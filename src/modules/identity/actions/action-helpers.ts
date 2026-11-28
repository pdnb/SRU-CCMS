import "server-only";
import { getRequestMeta } from "@/lib/http/request";
import { logger } from "@/lib/logger";
import { isAppError } from "@/lib/errors/app-error";
import type { ActionState } from "@/modules/identity/action-state";
import type { PermissionCode } from "@/modules/identity/permissions";
import { requirePermission } from "@/modules/identity/session";
import type { ActorContext } from "@/modules/identity/user-service";

export async function actorForPermission(permission: PermissionCode): Promise<ActorContext> {
  const access = await requirePermission(permission);
  const meta = await getRequestMeta();

  return {
    actorUserId: access.id,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  };
}

export function toActionError(error: unknown, fallback: string): ActionState {
  if (isAppError(error)) {
    return { status: "error", message: error.message };
  }

  logger.error({ err: error }, "Server action failed");
  return { status: "error", message: fallback };
}

export function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export function formOptionalString(formData: FormData, key: string): string | undefined {
  const value = formString(formData, key).trim();
  return value.length > 0 ? value : undefined;
}

export function formBoolean(formData: FormData, key: string): boolean {
  const value = formData.get(key);
  return value === "on" || value === "true" || value === "1";
}
