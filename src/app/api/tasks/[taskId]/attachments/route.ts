import { NextResponse } from "next/server";
import { apiJsonError, NO_STORE } from "@/lib/http/api";
import { getRequestMeta } from "@/lib/http/request";
import { assertUploadAllowed } from "@/lib/security/upload-limit";
import { assertSameOrigin, badUpload, readUploadForm } from "@/lib/http/upload-request";
import { uuidSchema } from "@/modules/organization/schemas";
import { requireApiUser } from "@/modules/work-management/api-access";
import { uploadAttachment } from "@/modules/work-management/attachment-service";
import { taskNotFound } from "@/modules/work-management/errors";
import { attachmentKindSchema } from "@/modules/work-management/schemas";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  try {
    const access = await requireApiUser();
    assertSameOrigin(request.headers);
    await assertUploadAllowed(access.id);

    const taskId = uuidSchema.safeParse((await params).taskId);
    if (!taskId.success) throw taskNotFound();

    const form = await readUploadForm(request);
    const file = form.get("file");
    if (!(file instanceof File)) throw badUpload("กรุณาเลือกไฟล์");

    const kind = attachmentKindSchema.safeParse(form.get("kind"));
    if (!kind.success) throw badUpload("ประเภทไฟล์แนบไม่ถูกต้อง");

    const meta = await getRequestMeta();
    const id = await uploadAttachment(
      taskId.data,
      {
        kind: kind.data,
        fileName: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      },
      { actorUserId: access.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent },
      await loadWorkContext(access.id),
    );

    return NextResponse.json({ id }, { status: 201, headers: { "Cache-Control": NO_STORE } });
  } catch (error) {
    return apiJsonError(error);
  }
}
