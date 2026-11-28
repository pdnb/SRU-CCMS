import "server-only";
import { requireAnyPagePermission } from "@/lib/auth/page-guard";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

/** Ticket pages serve both requesters and staff. */
export async function requireTicketPage(path: string) {
  const access = await requireAnyPagePermission(
    ["helpdesk.tickets.create", "helpdesk.tickets.read"],
    path,
  );
  return { access, context: await loadWorkContext(access.id) };
}
