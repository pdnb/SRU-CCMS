import { NextResponse } from "next/server";
import { apiJsonError, NO_STORE } from "@/lib/http/api";
import { getRequestMeta } from "@/lib/http/request";
import { assertUploadAllowed } from "@/lib/security/upload-limit";
import { assertSameOrigin, badUpload, readUploadForm } from "@/lib/http/upload-request";
import { uuidSchema } from "@/modules/organization/schemas";
import { uploadEvidence } from "@/modules/personnel-workload/evidence-service";
import { recordNotFound } from "@/modules/personnel-workload/record-transaction";
import { requireApiUser } from "@/modules/work-management/api-access";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ recordId: string }> },
) {
  try {
    const access = await requireApiUser();
    assertSameOrigin(request.headers);
    await assertUploadAllowed(access.id);

    const recordId = uuidSchema.safeParse((await params).recordId);
    if (!recordId.success) throw recordNotFound();

    const file = (await readUploadForm(request)).get("file");
    if (!(file instanceof File)) throw badUpload("กรุณาเลือกไฟล์");

    const meta = await getRequestMeta();
    const id = await uploadEvidence(
      recordId.data,
      { fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
      { actorUserId: access.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      await loadWorkContext(access.id),
    );

    return NextResponse.json({ id }, { status: 201, headers: { "Cache-Control": NO_STORE } });
  } catch (error) {
    return apiJsonError(error);
  }
}
