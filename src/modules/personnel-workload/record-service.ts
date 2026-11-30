import "server-only";
import {
  notifyWorkloadDecided,
  notifyWorkloadSubmitted,
} from "@/modules/notification/events/workload-events";
import { todayInBangkok } from "@/lib/datetime/date-only";
import type { ActorContext } from "@/modules/identity/user-service";
import { verifyBlockReason } from "@/modules/personnel-workload/access";
import {
  activityDateProblem,
  computeScore,
  recordCapabilities,
} from "@/modules/personnel-workload/rules";
import {
  assertOwnerMayChange,
  auditWorkload,
  recordLocked,
  recordShape,
  requireOpenPeriod,
  requireRecorder,
  withLockedRecord,
} from "@/modules/personnel-workload/record-transaction";
import type { WorkloadRecordInput } from "@/modules/personnel-workload/schemas";
import { transaction, type Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, denied, invalid, requireCan } from "@/modules/work-management/errors";

/** The current criteria of an item, copied onto the record. */
async function criteriaOf(tx: Tx, itemId: string) {
  const item = await tx.workloadItem.findUnique({
    where: { id: itemId },
    include: { group: { include: { category: true } } },
  });
  if (!item?.isActive || !item.group.isActive || !item.group.category.isActive) {
    throw invalid("ITEM_INACTIVE", "ไม่พบรายการภาระงานที่เลือก หรือถูกปิดใช้งานแล้ว");
  }

  return {
    minEvidenceCount: item.minEvidenceCount,
    snapshot: {
      categoryName: item.group.category.name,
      groupName: item.group.name,
      itemName: item.name,
      unitName: item.unitName,
      scorePerUnit: item.scorePerUnit,
    },
  };
}

/** The person's department on that day, from the assignment history. */
async function departmentOn(tx: Tx, personnelId: string, date: Date): Promise<string> {
  const assignment =
    (await tx.personnelAssignment.findFirst({
      where: {
        personnelId,
        startDate: { lte: date },
        OR: [{ endDate: null }, { endDate: { gte: date } }],
      },
      orderBy: { startDate: "desc" },
    })) ?? (await tx.personnelAssignment.findFirst({ where: { personnelId, endDate: null } }));

  if (!assignment) {
    throw conflict("NO_DEPARTMENT", "ไม่พบสังกัดหน่วยงานของคุณ กรุณาติดต่อผู้ดูแลข้อมูลบุคลากร");
  }
  return assignment.departmentId;
}

function assertActivityDate(
  date: Date,
  period: { startDate: Date; endDate: Date },
  today: Date,
): void {
  const problem = activityDateProblem(date, period, today);
  if (problem === "OUTSIDE_PERIOD") {
    throw invalid("OUTSIDE_PERIOD", "วันที่ปฏิบัติงานอยู่นอกช่วงของรอบประเมิน");
  }
  if (problem === "IN_FUTURE") {
    throw invalid("DATE_IN_FUTURE", "วันที่ปฏิบัติงานต้องไม่เป็นวันในอนาคต");
  }
}

/** Validates the claim against the period and builds the stored columns. */
async function recordData(tx: Tx, personnelId: string, input: WorkloadRecordInput, today: Date) {
  const { activityDate } = input;
  const period = await requireOpenPeriod(tx, input.periodId);
  assertActivityDate(activityDate, period, today);
  const { snapshot } = await criteriaOf(tx, input.itemId);

  return {
    periodId: input.periodId,
    itemId: input.itemId,
    departmentId: await departmentOn(tx, personnelId, activityDate),
    activityDate,
    title: input.title,
    description: input.description ?? null,
    quantity: input.quantity,
    ...snapshot,
    totalScore: computeScore(input.quantity, snapshot.scorePerUnit),
  };
}

export async function createRecord(
  input: WorkloadRecordInput,
  actor: ActorContext,
  context: WorkContext,
  today: Date = todayInBangkok(),
): Promise<string> {
  const personnelId = requireRecorder(context);

  return transaction(async (tx) => {
    const data = await recordData(tx, personnelId, input, today);
    const record = await tx.workloadRecord.create({ data: { ...data, personnelId } });
    await auditWorkload(tx, actor, "workload.record.created", record.id, {
      title: record.title,
      totalScore: data.totalScore,
    });
    return record.id;
  });
}

export async function updateRecord(
  recordId: string,
  input: WorkloadRecordInput,
  actor: ActorContext,
  context: WorkContext,
  today: Date = todayInBangkok(),
): Promise<void> {
  requireRecorder(context);

  await withLockedRecord(recordId, context, async (tx, record) => {
    assertOwnerMayChange(context, record);
    await requireOpenPeriod(tx, record.periodId);
    const data = await recordData(tx, record.personnelId, input, today);

    await tx.workloadRecord.update({ where: { id: recordId }, data });
    await auditWorkload(tx, actor, "workload.record.updated", recordId, {
      title: data.title,
      totalScore: data.totalScore,
    });
  });
}

export async function submitRecord(
  recordId: string,
  actor: ActorContext,
  context: WorkContext,
  today: Date = todayInBangkok(),
): Promise<void> {
  requireRecorder(context);

  await withLockedRecord(recordId, context, async (tx, record) => {
    assertOwnerMayChange(context, record);
    const period = await requireOpenPeriod(tx, record.periodId);
    assertActivityDate(record.activityDate, period, today);

    const { snapshot, minEvidenceCount } = await criteriaOf(tx, record.itemId);
    const evidenceCount = await tx.workloadEvidence.count({
      where: { recordId, deletedAt: null },
    });
    if (evidenceCount < minEvidenceCount) {
      throw conflict(
        "EVIDENCE_REQUIRED",
        `ต้องแนบหลักฐานอย่างน้อย ${minEvidenceCount} ไฟล์ (แนบแล้ว ${evidenceCount})`,
      );
    }

    const totalScore = computeScore(record.quantity, snapshot.scorePerUnit);
    const round = record.submissionRound + 1;
    await tx.workloadRecord.update({
      where: { id: recordId },
      data: {
        ...snapshot,
        departmentId: await departmentOn(tx, record.personnelId, record.activityDate),
        totalScore,
        status: "SUBMITTED",
        submissionRound: round,
        submittedAt: new Date(),
      },
    });
    await tx.workloadApproval.create({
      data: {
        recordId,
        round,
        submittedById: actor.actorUserId,
        quantity: record.quantity,
        totalScore,
        evidenceCount,
      },
    });
    await auditWorkload(tx, actor, "workload.record.submitted", recordId, { round, totalScore });
    await notifyWorkloadSubmitted(tx, recordId, actor.actorUserId);
  });
}

/** A withdrawn record is kept; nothing is deleted. */
export async function cancelRecord(
  recordId: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireRecorder(context);

  await withLockedRecord(recordId, context, async (tx, record) => {
    assertOwnerMayChange(context, record);
    await tx.workloadRecord.update({ where: { id: recordId }, data: { status: "CANCELLED" } });
    await auditWorkload(tx, actor, "workload.record.cancelled", recordId);
  });
}

const OUTCOME = {
  VERIFY: "VERIFIED",
  RETURN: "RETURNED",
  REJECT: "REJECTED",
} as const;

export async function decideRecord(
  recordId: string,
  input: { approvalId: string; decision: keyof typeof OUTCOME; comment?: string },
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "workload.records.verify");
  const comment = input.comment?.trim() || null;
  const status = OUTCOME[input.decision];

  await withLockedRecord(recordId, context, async (tx, record) => {
    const pending = await tx.workloadApproval.findFirst({
      where: { recordId, status: "PENDING" },
    });
    const submittedById = pending?.submittedById ?? "";

    const reason = verifyBlockReason(context, recordShape(record), submittedById);
    if (reason === "OWN_RECORD") {
      throw denied("OWN_RECORD", "ตรวจรับภาระงานของตนเองไม่ได้");
    }
    if (reason) throw denied("NOT_ELIGIBLE", "บันทึกนี้อยู่นอกขอบเขตการตรวจรับของคุณ");

    // The verifier must decide the submission they actually looked at.
    if (!pending || pending.id !== input.approvalId) {
      throw conflict("STALE_SUBMISSION", "รายการนี้ถูกตรวจหรือส่งใหม่แล้ว กรุณาเปิดดูอีกครั้ง");
    }
    if (!recordCapabilities(record.status).reviewable) throw recordLocked();
    if (status !== "VERIFIED" && !comment) {
      throw invalid("COMMENT_REQUIRED", "กรุณาระบุเหตุผลเมื่อส่งกลับหรือไม่รับรอง");
    }

    const decidedAt = new Date();
    await tx.workloadApproval.update({
      where: { id: pending.id },
      data: { status, comment, decidedById: actor.actorUserId, decidedAt },
    });
    await tx.workloadRecord.update({
      where: { id: recordId },
      data: { status, verifiedAt: status === "VERIFIED" ? decidedAt : null },
    });
    await auditWorkload(tx, actor, `workload.record.${status.toLowerCase()}`, recordId, {
      round: pending.round,
      comment,
    });
    await notifyWorkloadDecided(tx, recordId, status, actor.actorUserId);
  });
}
