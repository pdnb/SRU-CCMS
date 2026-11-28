import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getRequestMeta } from "@/lib/http/request";
import type { ActionState } from "@/modules/identity/action-state";
import { formString, toActionError } from "@/modules/identity/actions/action-helpers";
import type { UserAccess } from "@/modules/identity/access";
import type { PermissionCode } from "@/modules/identity/permissions";
import { requireAnyPermission } from "@/modules/identity/session";
import type { ActorContext } from "@/modules/identity/user-service";
import { uuidSchema } from "@/modules/organization/schemas";
import type { WorkContext } from "@/modules/work-management/access";
import { invalid } from "@/modules/work-management/errors";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export interface WorkRequest {
  actor: ActorContext;
  context: WorkContext;
}

/** Authenticates, checks the permission, then loads data-scope authority. */
export async function workRequest(
  ...permissions: [PermissionCode, ...PermissionCode[]]
): Promise<WorkRequest> {
  const access: UserAccess = await requireAnyPermission(permissions);
  const meta = await getRequestMeta();

  return {
    actor: { actorUserId: access.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
    context: await loadWorkContext(access.id),
  };
}

export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw invalid("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง");
  }
  return parsed.data;
}

export function requireId(formData: FormData, key: string): string {
  return parseInput(uuidSchema, formString(formData, key));
}

/** Runs a mutation that stays on the same page and refreshes it. */
export async function performAction(
  options: { success: string; failure: string; paths: () => string[] },
  run: () => Promise<unknown>,
): Promise<ActionState> {
  try {
    await run();
  } catch (error) {
    return toActionError(error, options.failure);
  }

  for (const path of options.paths()) revalidatePath(path);
  return { status: "success", message: options.success };
}
