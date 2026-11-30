import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import { apiData, handleApi } from "@/modules/integration/api-handler";
import { userName } from "@/modules/work-management/task-query-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(request, "profile:read", async ({ userId, scopes }) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, ...userName });
    return apiData({ id: userId, displayName: displayNameOf(user), scopes });
  });
}
