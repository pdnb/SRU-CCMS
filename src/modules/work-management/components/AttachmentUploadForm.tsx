"use client";

import { FileUploadForm } from "@/components/common/FileUploadForm";
import type { AttachmentKind } from "@/generated/prisma/enums";
import { ATTACHMENT_KIND_LABELS } from "@/modules/work-management/labels";

export function AttachmentUploadForm({
  taskId,
  kinds,
}: {
  taskId: string;
  kinds: AttachmentKind[];
}) {
  return (
    <FileUploadForm
      endpoint={`/api/tasks/${taskId}/attachments`}
      kinds={kinds.map((kind) => ({ value: kind, label: ATTACHMENT_KIND_LABELS[kind] }))}
    />
  );
}
