import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import {
  canUseWorkload,
  canViewRecord,
  isOwnRecord,
  verifiableRecordWhere,
  verifyBlockReason,
  visibleRecordWhere,
} from "@/modules/personnel-workload/access";
import { recordCapabilities } from "@/modules/personnel-workload/rules";
import {
  accessInclude,
  recordNotFound,
  recordShape,
} from "@/modules/personnel-workload/record-transaction";
import type { RecordListQuery } from "@/modules/personnel-workload/schemas";
import { NO_MATCH_ID } from "@/modules/service-shared/records";
import { pageResult, pageWindow } from "@/modules/service-shared/schemas";
import { can, type WorkContext } from "@/modules/work-management/access";
import { denied, requireCan } from "@/modules/work-management/errors";
import { userName } from "@/modules/work-management/task-query-service";

export function requireWorkloadAccess(context: WorkContext): void {
  if (!canUseWorkload(context)) throw denied("FORBIDDEN", "คุณไม่มีสิทธิ์ดำเนินการนี้");
}

const listInclude = {
  personnel: { select: { displayName: true } },
  period: { select: { code: true, name: true } },
} satisfies Prisma.WorkloadRecordInclude;

type ListRecord = Prisma.WorkloadRecordGetPayload<{ include: typeof listInclude }>;

const toListRow = (record: ListRecord) => ({
  id: record.id,
  title: record.title,
  itemName: record.itemName,
  unitName: record.unitName,
  quantity: record.quantity.toFixed(2),
  totalScore: record.totalScore.toFixed(2),
  status: record.status,
  activityDate: record.activityDate,
  submittedAt: record.submittedAt,
  periodName: record.period.name,
  personName: record.personnel.displayName,
});

export async function queryWorkloadRecords(context: WorkContext, query: RecordListQuery) {
  requireWorkloadAccess(context);
  // Filters are always combined with the visibility rule, never replace it.
  const filters: Prisma.WorkloadRecordWhereInput[] = [visibleRecordWhere(context)];
  if (query.mine) filters.push({ personnelId: context.selfPersonnelId ?? NO_MATCH_ID });
  if (query.periodId) filters.push({ periodId: query.periodId });
  if (query.personnelId) filters.push({ personnelId: query.personnelId });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.q) {
    filters.push({
      OR: [
        { title: { contains: query.q, mode: "insensitive" } },
        { itemName: { contains: query.q, mode: "insensitive" } },
        { personnel: { displayName: { contains: query.q, mode: "insensitive" } } },
      ],
    });
  }
  const where: Prisma.WorkloadRecordWhereInput = { AND: filters };

  const [records, total] = await Promise.all([
    prisma.workloadRecord.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { id: "asc" }],
      ...pageWindow(query),
      include: listInclude,
    }),
    prisma.workloadRecord.count({ where }),
  ]);

  return pageResult(records.map(toListRow), total, query);
}

/** Submissions waiting for this reviewer, oldest first. */
export async function listReviewQueue(
  context: WorkContext,
  query: { page: number; pageSize: number },
) {
  requireCan(context, "workload.records.verify");
  const where: Prisma.WorkloadRecordWhereInput = {
    AND: [verifiableRecordWhere(context), { status: "SUBMITTED" }],
  };
  const [records, total] = await Promise.all([
    prisma.workloadRecord.findMany({
      where,
      orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
      ...pageWindow(query),
      include: listInclude,
    }),
    prisma.workloadRecord.count({ where }),
  ]);

  return pageResult(records.map(toListRow), total, query);
}

export async function getRecordDetail(recordId: string, context: WorkContext) {
  const record = await prisma.workloadRecord.findUnique({
    where: { id: recordId },
    include: {
      ...accessInclude,
      period: true,
      department: { select: { name: true } },
      item: { select: { description: true, minEvidenceCount: true } },
      evidences: {
        where: { deletedAt: null },
        orderBy: { createdAt: "asc" },
        include: { uploadedBy: userName },
      },
      approvals: {
        orderBy: { round: "desc" },
        include: { submittedBy: userName, decidedBy: userName },
      },
    },
  });
  if (!record || !canViewRecord(context, recordShape(record))) throw recordNotFound();

  const capabilities = recordCapabilities(record.status);
  const owner =
    can(context, "workload.records.record") &&
    context.personnelId !== null &&
    isOwnRecord(context, record);
  const pending = record.approvals.find((approval) => approval.status === "PENDING");

  return {
    record: {
      id: record.id,
      title: record.title,
      description: record.description,
      status: record.status,
      activityDate: record.activityDate,
      periodId: record.periodId,
      periodName: record.period.name,
      periodStatus: record.period.status,
      itemId: record.itemId,
      categoryName: record.categoryName,
      groupName: record.groupName,
      itemName: record.itemName,
      itemDescription: record.item.description,
      unitName: record.unitName,
      quantity: record.quantity.toFixed(2),
      scorePerUnit: record.scorePerUnit.toFixed(2),
      totalScore: record.totalScore.toFixed(2),
      minEvidenceCount: record.item.minEvidenceCount,
      personnelId: record.personnelId,
      personName: record.personnel.displayName,
      departmentName: record.department.name,
      verifiedAt: record.verifiedAt,
    },
    evidences: record.evidences.map((file) => ({
      id: file.id,
      originalName: file.originalName,
      sizeBytes: file.sizeBytes,
      uploadedByName: displayNameOf(file.uploadedBy),
      createdAt: file.createdAt,
    })),
    approvals: record.approvals.map((approval) => ({
      id: approval.id,
      round: approval.round,
      status: approval.status,
      quantity: approval.quantity.toFixed(2),
      totalScore: approval.totalScore.toFixed(2),
      evidenceCount: approval.evidenceCount,
      submittedByName: displayNameOf(approval.submittedBy),
      submittedAt: approval.submittedAt,
      decidedByName: approval.decidedBy ? displayNameOf(approval.decidedBy) : null,
      decidedAt: approval.decidedAt,
      comment: approval.comment,
    })),
    canEdit: owner && capabilities.editable && record.period.status === "OPEN",
    canCancel: owner && capabilities.editable,
    pendingApprovalId:
      pending &&
      capabilities.reviewable &&
      verifyBlockReason(context, recordShape(record), pending.submittedById) === null
        ? pending.id
        : null,
  };
}
