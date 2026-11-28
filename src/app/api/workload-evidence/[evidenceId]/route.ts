import { apiJsonError } from "@/lib/http/api";
import { fileDownload } from "@/lib/http/download";
import { uuidSchema } from "@/modules/organization/schemas";
import { evidenceNotFound, openEvidence } from "@/modules/personnel-workload/evidence-service";
import { requireApiUser } from "@/modules/work-management/api-access";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Files are only ever served here, after authorization, and always downloaded. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ evidenceId: string }> },
) {
  try {
    const access = await requireApiUser();

    const evidenceId = uuidSchema.safeParse((await params).evidenceId);
    if (!evidenceId.success) throw evidenceNotFound();

    return fileDownload(await openEvidence(evidenceId.data, await loadWorkContext(access.id)));
  } catch (error) {
    return apiJsonError(error);
  }
}
