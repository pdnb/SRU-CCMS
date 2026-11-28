import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";
import { inspectUpload } from "@/lib/security/file-validation";
import { getStorage, type ObjectStorage } from "@/lib/storage";
import { MAX_ATTACHMENTS_PER_TASK, MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import type { ActorContext } from "@/modules/identity/user-service";
import { canManageTicket, canViewTicket } from "@/modules/helpdesk/access";
import { ticketCapabilities } from "@/modules/helpdesk/ticket-actions";
import { isTicketClosed } from "@/modules/helpdesk/ticket-lifecycle";
import {
  auditTicket,
  ticketClosed,
  ticketShape,
  withLockedTicket,
  type LockedTicket,
} from "@/modules/helpdesk/ticket-transaction";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, denied, missing } from "@/modules/work-management/errors";

const attachmentNotFound = () => missing("ATTACHMENT_NOT_FOUND", "ไม่พบไฟล์แนบ");

function mayAttach(context: WorkContext, ticket: LockedTicket): boolean {
  return ticketCapabilities(context, {
    ...ticketShape(ticket),
    status: ticket.status,
    resolvedById: ticket.resolvedById,
    escalationLevel: ticket.escalationLevel,
  }).attach;
}

function assertMayUpload(context: WorkContext, ticket: LockedTicket): void {
  if (isTicketClosed(ticket.status)) throw ticketClosed();
  if (!mayAttach(context, ticket)) {
    throw denied("FORBIDDEN", "แนบไฟล์ได้เฉพาะผู้แจ้ง ผู้รับผิดชอบ และผู้จัดการเรื่อง");
  }
}

export async function uploadTicketAttachment(
  ticketId: string,
  input: { fileName: string; bytes: Uint8Array },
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
  await withLockedTicket(ticketId, context, async (_tx, ticket) =>
    assertMayUpload(context, ticket),
  );

  const storageKey = `tickets/${ticketId}/${randomUUID()}.${file.extension}`;
  await storage.put(storageKey, input.bytes, file.mimeType);

  try {
    return await withLockedTicket(ticketId, context, async (tx, ticket) => {
      assertMayUpload(context, ticket);

      const active = await tx.ticketAttachment.count({ where: { ticketId, deletedAt: null } });
      if (active >= MAX_ATTACHMENTS_PER_TASK) {
        throw conflict("ATTACHMENT_LIMIT", `แนบไฟล์ได้ไม่เกิน ${MAX_ATTACHMENTS_PER_TASK} ไฟล์ต่อเรื่อง`);
      }

      const sha256 = createHash("sha256").update(input.bytes).digest("hex");
      const attachment = await tx.ticketAttachment.create({
        data: {
          ticketId,
          originalName: file.fileName,
          storageKey,
          mimeType: file.mimeType,
          sizeBytes: input.bytes.length,
          sha256,
          uploadedById: actor.actorUserId,
        },
      });
      await auditTicket(tx, actor, "helpdesk.ticket.attachment_added", ticketId, {
        attachmentId: attachment.id,
        name: file.fileName,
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
  const attachment = await prisma.ticketAttachment.findUnique({
    where: { id: attachmentId },
    include: { ticket: { include: { assignments: { where: { endedAt: null } } } } },
  });

  if (
    !attachment ||
    attachment.deletedAt ||
    !canViewTicket(context, ticketShape(attachment.ticket))
  ) {
    throw attachmentNotFound();
  }

  return attachment;
}

/** Soft delete: the record and the stored object remain for audit. */
export async function deleteTicketAttachment(
  attachmentId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  const { ticketId } = await findLiveAttachment(attachmentId, context);

  await withLockedTicket(ticketId, context, async (tx, ticket) => {
    const attachment = await tx.ticketAttachment.findUnique({ where: { id: attachmentId } });
    if (!attachment || attachment.deletedAt) throw attachmentNotFound();
    if (isTicketClosed(ticket.status)) throw ticketClosed();

    const ownUpload = attachment.uploadedById === actor.actorUserId && mayAttach(context, ticket);
    if (!ownUpload && !canManageTicket(context, ticket)) {
      throw denied("FORBIDDEN", "ลบได้เฉพาะผู้อัปโหลดหรือผู้จัดการเรื่อง");
    }

    await tx.ticketAttachment.update({
      where: { id: attachmentId },
      data: { deletedAt: new Date(), deletedById: actor.actorUserId },
    });
    await auditTicket(tx, actor, "helpdesk.ticket.attachment_removed", ticketId, {
      attachmentId,
      name: attachment.originalName,
    });
  });
}

/** Authorized download that verifies the stored bytes before returning them. */
export async function openTicketAttachment(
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

  return { fileName: attachment.originalName, mimeType: attachment.mimeType, bytes };
}
