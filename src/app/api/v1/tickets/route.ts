import { ticketCreateSchema, ticketListQuerySchema } from "@/modules/helpdesk/schemas";
import { queryTickets } from "@/modules/helpdesk/ticket-query-service";
import { createTicket } from "@/modules/helpdesk/ticket-service";
import { apiData, handleApi, readJson } from "@/modules/integration/api-handler";
import { getApiTicket, requireTicketReader } from "@/modules/integration/resources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(request, "tickets:read", async ({ context }) => {
    requireTicketReader(context);
    const query = ticketListQuerySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const result = await queryTickets(context, query);

    return apiData(
      result.rows.map((row) => ({
        id: row.id,
        ticketNo: row.ticketNo,
        title: row.title,
        status: row.status,
        priority: row.priority,
        categoryName: row.categoryName,
        requesterName: row.requesterName,
        assigneeName: row.assigneeName,
        resolutionDueAt: row.resolutionDueAt,
      })),
      { meta: { page: query.page, pageSize: query.pageSize, total: result.total } },
    );
  });
}

export function POST(request: Request) {
  return handleApi(request, "tickets:create", async ({ actor, context }) => {
    const input = await readJson(request, ticketCreateSchema);
    const id = await createTicket(input, actor, context);
    const ticket = await getApiTicket(context, id);
    return apiData(ticket, { status: 201 });
  });
}
