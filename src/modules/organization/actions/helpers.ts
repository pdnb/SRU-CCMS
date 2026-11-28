import "server-only";
import { getRequestMeta } from "@/lib/http/request";
import { requirePermission } from "@/modules/identity/session";
import type { PermissionCode } from "@/modules/identity/permissions";
import type { ActorContext } from "@/modules/identity/user-service";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import type { ScopeContext } from "@/modules/organization/scope";

export interface OrganizationActor {
  actor: ActorContext;
  scope: ScopeContext;
}

export async function actorAndScopeForPermission(
  permission: PermissionCode,
): Promise<OrganizationActor> {
  const access = await requirePermission(permission);
  const meta = await getRequestMeta();
  const scope = await resolveScopeContext(access);

  return {
    actor: {
      actorUserId: access.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    scope,
  };
}
