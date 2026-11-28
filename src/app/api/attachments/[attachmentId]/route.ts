import { apiJsonError } from "@/lib/http/api";
import { fileDownload } from "@/lib/http/download";
import { uuidSchema } from "@/modules/organization/schemas";
import { requireApiUser } from "@/modules/work-management/api-access";
import { openAttachment } from "@/modules/work-management/attachment-service";
import { missing } from "@/modules/work-management/errors";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Files are only ever served here, after authorization, and always downloaded. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ attachmentId: string }> },
) {
  try {
    const access = await requireApiUser();

    const attachmentId = uuidSchema.safeParse((await params).attachmentId);
    if (!attachmentId.success) throw missing("ATTACHMENT_NOT_FOUND", "ไม่พบไฟล์แนบ");

    const file = await openAttachment(attachmentId.data, await loadWorkContext(access.id));

    return fileDownload(file);
  } catch (error) {
    return apiJsonError(error);
  }
}
