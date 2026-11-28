import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { AttachmentKind } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";
import { inspectUpload } from "@/lib/security/file-validation";
import { getStorage, type ObjectStorage } from "@/lib/storage";
import { MAX_ATTACHMENTS_PER_TASK, MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  can,
  canManageTask,
  canViewTask,
  isAssignee,
  type WorkContext,
} from "@/modules/work-management/access";
import { conflict, denied, missing, taskLocked } from "@/modules/work-management/errors";
import { taskCapabilities } from "@/modules/work-management/task-lifecycle";
import {
  accessShape,
  auditTask,
  withLockedTask,
  type LockedTask,
} from "@/modules/work-management/task-transaction";

const attachmentNotFound = () => missing("ATTACHMENT_NOT_FOUND", "ไม่พบไฟล์แนบ");

/** Evidence comes from assignees; reference files also from the task's managers. */
export function canAttach(
  context: WorkContext,
  task: Pick<LockedTask, "departmentId" | "teamId" | "createdById" | "assignees">,
  kind: AttachmentKind,
): boolean {
  const asAssignee = can(context, "work.tasks.report") && isAssignee(context, accessShape(task));

  if (kind === "EVIDENCE") return asAssignee;
  return asAssignee || canManageTask(context, "work.tasks.update", task);
}

function assertMayUpload(context: WorkContext, task: LockedTask, kind: AttachmentKind): void {
  if (!canAttach(context, task, kind)) {
    throw denied("FORBIDDEN", "คุณไม่มีสิทธิ์แนบไฟล์ประเภทนี้ในงานนี้");
  }
  if (!taskCapabilities(task.status).evidenceMutable) throw taskLocked();
}

export async function uploadAttachment(
  taskId: string,
  input: { kind: AttachmentKind; fileName: string; bytes: Uint8Array },
  actor: ActorContext,
  context: WorkContext,
  storage: ObjectStorage = getStorage(),
): Promise<string> {
  const file = inspectUpload({
    name: input.fileName,
    bytes: input.bytes,
    maxBytes: MAX_UPLOAD_BYTES,
  });

  // Authorize before writing anything, without holding the lock during the transfer.
  await withLockedTask(taskId, context, async (_tx, task) =>
    assertMayUpload(context, task, input.kind),
  );

  const storageKey = `tasks/${taskId}/${randomUUID()}.${file.extension}`;
  await storage.put(storageKey, input.bytes, file.mimeType);

  try {
    return await withLockedTask(taskId, context, async (tx, task) => {
      assertMayUpload(context, task, input.kind);

      const active = await tx.attachment.count({ where: { taskId, deletedAt: null } });
      if (active >= MAX_ATTACHMENTS_PER_TASK) {
        throw conflict("ATTACHMENT_LIMIT", `แนบไฟล์ได้ไม่เกิน ${MAX_ATTACHMENTS_PER_TASK} ไฟล์ต่องาน`);
      }

      const sha256 = createHash("sha256").update(input.bytes).digest("hex");
      const attachment = await tx.attachment.create({
        data: {
          taskId,
          kind: input.kind,
          originalName: file.fileName,
          storageKey,
          mimeType: file.mimeType,
          sizeBytes: input.bytes.length,
          sha256,
          uploadedById: actor.actorUserId,
        },
      });
      await auditTask(tx, actor, "work.task.attachment_added", taskId, {
        attachmentId: attachment.id,
        name: file.fileName,
        kind: input.kind,
        sha256,
      });

      return attachment.id;
    });
  } catch (error) {
    await storage.remove(storageKey).catch((cause: unknown) => {
      logger.error({ err: cause, storageKey }, "Failed to remove an orphaned upload");
    });
    throw error;
  }
}

async function findLiveAttachment(attachmentId: string, context: WorkContext) {
  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
    include: { task: { include: { assignees: { where: { removedAt: null } } } } },
  });

  if (!attachment || attachment.deletedAt || !canViewTask(context, accessShape(attachment.task))) {
    throw attachmentNotFound();
  }

  return attachment;
}

/** Soft delete: the record and the stored object remain for audit. */
export async function deleteAttachment(
  attachmentId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  const { taskId } = await findLiveAttachment(attachmentId, context);

  await withLockedTask(taskId, context, async (tx, task) => {
    const attachment = await tx.attachment.findUnique({ where: { id: attachmentId } });
    if (!attachment || attachment.deletedAt) throw attachmentNotFound();

    const ownUpload =
      attachment.uploadedById === actor.actorUserId && canAttach(context, task, attachment.kind);
    if (!ownUpload && !canManageTask(context, "work.tasks.update", task)) {
      throw denied("FORBIDDEN", "ลบได้เฉพาะผู้อัปโหลดหรือผู้ดูแลงาน");
    }
    if (!taskCapabilities(task.status).evidenceMutable) throw taskLocked();

    await tx.attachment.update({
      where: { id: attachmentId },
      data: { deletedAt: new Date(), deletedById: actor.actorUserId },
    });
    await auditTask(tx, actor, "work.task.attachment_removed", taskId, {
      attachmentId,
      name: attachment.originalName,
      kind: attachment.kind,
    });
  });

  return taskId;
}

/** Authorized download that verifies the stored bytes before returning them. */
export async function openAttachment(
  attachmentId: string,
  context: WorkContext,
  storage: ObjectStorage = getStorage(),
) {
  const attachment = await findLiveAttachment(attachmentId, context);
  const bytes = await storage.get(attachment.storageKey);

  if (createHash("sha256").update(bytes).digest("hex") !== attachment.sha256) {
    logger.error({ attachmentId }, "Stored attachment does not match its checksum");
    throw new AppError("ไฟล์ในระบบจัดเก็บไม่ตรงกับต้นฉบับ กรุณาติดต่อผู้ดูแลระบบ", {
      code: "ATTACHMENT_CORRUPTED",
      httpStatus: 500,
    });
  }

  return {
    fileName: attachment.originalName,
    mimeType: attachment.mimeType,
    bytes,
  };
}
