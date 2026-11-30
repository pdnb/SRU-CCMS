import { NextResponse } from "next/server";
import { apiJsonError, NO_STORE } from "@/lib/http/api";
import { getRequestMeta } from "@/lib/http/request";
import { assertUploadAllowed } from "@/lib/security/upload-limit";
import { assertSameOrigin, badUpload, readUploadForm } from "@/lib/http/upload-request";
import { uploadTicketAttachment } from "@/modules/helpdesk/attachment-service";
import { ticketNotFound } from "@/modules/helpdesk/ticket-transaction";
import { uuidSchema } from "@/modules/organization/schemas";
import { requireApiUser } from "@/modules/work-management/api-access";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ ticketId: string }> },
) {
  try {
    const access = await requireApiUser();
    assertSameOrigin(request.headers);
    await assertUploadAllowed(access.id);

    const ticketId = uuidSchema.safeParse((await params).ticketId);
    if (!ticketId.success) throw ticketNotFound();

    const file = (await readUploadForm(request)).get("file");
    if (!(file instanceof File)) throw badUpload("กรุณาเลือกไฟล์");

    const meta = await getRequestMeta();
    const id = await uploadTicketAttachment(
      ticketId.data,
      { fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
      { actorUserId: access.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      await loadWorkContext(access.id),
    );

    return NextResponse.json({ id }, { status: 201, headers: { "Cache-Control": NO_STORE } });
  } catch (error) {
    return apiJsonError(error);
  }
}
