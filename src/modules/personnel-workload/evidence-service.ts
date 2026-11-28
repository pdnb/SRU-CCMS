/** Supporting files of workload records, in private object storage. */
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";
import { inspectUpload } from "@/lib/security/file-validation";
import { getStorage, type ObjectStorage } from "@/lib/storage";
import { MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewRecord } from "@/modules/personnel-workload/access";
import { MAX_EVIDENCE_PER_RECORD } from "@/modules/personnel-workload/rules";
import {
  accessInclude,
  assertOwnerMayChange,
  auditWorkload,
  recordShape,
  requireOpenPeriod,
  requireRecorder,
  withLockedRecord,
  type LockedRecord,
} from "@/modules/personnel-workload/record-transaction";
import type { Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, missing } from "@/modules/work-management/errors";

export const evidenceNotFound = () => missing("ATTACHMENT_NOT_FOUND", "ไม่พบไฟล์หลักฐาน");

async function assertMayChangeEvidence(
  tx: Tx,
  context: WorkContext,
  record: LockedRecord,
): Promise<void> {
  assertOwnerMayChange(context, record);
  await requireOpenPeriod(tx, record.periodId);
}

/** Adding evidence never changes the record's status. */
export async function uploadEvidence(
  recordId: string,
  input: { fileName: string; bytes: Uint8Array },
  actor: ActorContext,
  context: WorkContext,
  storage: ObjectStorage = getStorage(),
): Promise<string> {
  requireRecorder(context);
  const file = inspectUpload({
    name: input.fileName,
    bytes: input.bytes,
    maxBytes: MAX_UPLOAD_BYTES,
  });

  // Authorize before writing anything, without holding the lock during the transfer.
  await withLockedRecord(recordId, context, (tx, record) =>
    assertMayChangeEvidence(tx, context, record),
  );

  const storageKey = `workload/${recordId}/${randomUUID()}.${file.extension}`;
  await storage.put(storageKey, input.bytes, file.mimeType);

  try {
    return await withLockedRecord(recordId, context, async (tx, record) => {
      await assertMayChangeEvidence(tx, context, record);

      const active = await tx.workloadEvidence.count({ where: { recordId, deletedAt: null } });
      if (active >= MAX_EVIDENCE_PER_RECORD) {
        throw conflict("ATTACHMENT_LIMIT", `แนบหลักฐานได้ไม่เกิน ${MAX_EVIDENCE_PER_RECORD} ไฟล์ต่อบันทึก`);
      }

      const sha256 = createHash("sha256").update(input.bytes).digest("hex");
      const evidence = await tx.workloadEvidence.create({
        data: {
          recordId,
          originalName: file.fileName,
          storageKey,
          mimeType: file.mimeType,
          sizeBytes: input.bytes.length,
          sha256,
          uploadedById: actor.actorUserId,
        },
      });
      await auditWorkload(tx, actor, "workload.record.evidence_added", recordId, {
        evidenceId: evidence.id,
        name: file.fileName,
        sha256,
      });
      return evidence.id;
    });
  } catch (error) {
    await storage.remove(storageKey).catch((cause: unknown) => {
      logger.error({ err: cause, storageKey }, "Failed to remove an orphaned upload");
    });
    throw error;
  }
}

async function findLiveEvidence(evidenceId: string, context: WorkContext) {
  const evidence = await prisma.workloadEvidence.findUnique({
    where: { id: evidenceId },
    include: { record: { include: accessInclude } },
  });
  if (!evidence || evidence.deletedAt || !canViewRecord(context, recordShape(evidence.record))) {
    throw evidenceNotFound();
  }
  return evidence;
}

/** Soft delete: the row and the stored object remain for audit. */
export async function deleteEvidence(
  evidenceId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireRecorder(context);
  const { recordId, originalName } = await findLiveEvidence(evidenceId, context);

  await withLockedRecord(recordId, context, async (tx, record) => {
    await assertMayChangeEvidence(tx, context, record);
    const { count } = await tx.workloadEvidence.updateMany({
      where: { id: evidenceId, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: actor.actorUserId },
    });
    if (count === 0) throw evidenceNotFound();
    await auditWorkload(tx, actor, "workload.record.evidence_removed", recordId, {
      evidenceId,
      name: originalName,
    });
  });

  return recordId;
}

/** Authorized download that verifies the stored bytes before returning them. */
export async function openEvidence(
  evidenceId: string,
  context: WorkContext,
  storage: ObjectStorage = getStorage(),
) {
  const evidence = await findLiveEvidence(evidenceId, context);
  const bytes = await storage.get(evidence.storageKey);

  if (createHash("sha256").update(bytes).digest("hex") !== evidence.sha256) {
    logger.error({ evidenceId }, "Stored attachment does not match its checksum");
    throw new AppError("ไฟล์ในระบบจัดเก็บไม่ตรงกับต้นฉบับ กรุณาติดต่อผู้ดูแลระบบ", {
      code: "ATTACHMENT_CORRUPTED",
      httpStatus: 500,
    });
  }

  return { fileName: evidence.originalName, mimeType: evidence.mimeType, bytes };
}
