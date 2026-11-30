import { apiData, handleApi } from "@/modules/integration/api-handler";
import { getApiTicket } from "@/modules/integration/resources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  return handleApi(request, "tickets:read", async ({ context }) =>
    apiData(await getApiTicket(context, (await params).ticketId)),
  );
}
