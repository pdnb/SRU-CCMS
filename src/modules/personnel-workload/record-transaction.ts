/** Locking, ownership and auditing shared by the record and evidence services. */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewRecord, type RecordShape } from "@/modules/personnel-workload/access";
import { recordCapabilities } from "@/modules/personnel-workload/rules";
import { auditRecord, transaction, type Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, denied, missing, requireCan } from "@/modules/work-management/errors";

export const recordNotFound = () => missing("RECORD_NOT_FOUND", "ไม่พบบันทึกภาระงาน");

export const recordLocked = () =>
  conflict("RECORD_LOCKED", "บันทึกอยู่ระหว่างตรวจหรือสิ้นสุดแล้ว จึงแก้ไขไม่ได้");

/** What is needed to decide who may reach a record. */
export const accessInclude = {
  personnel: {
    select: {
      id: true,
      displayName: true,
      employeeCode: true,
      teamMemberships: { where: { endDate: null }, select: { teamId: true } },
    },
  },
} satisfies Prisma.WorkloadRecordInclude;

export const recordShape = (record: {
  personnelId: string;
  departmentId: string;
  personnel: { teamMemberships: Array<{ teamId: string }> };
}): RecordShape => ({
  personnelId: record.personnelId,
  departmentId: record.departmentId,
  ownerTeamIds: record.personnel.teamMemberships.map((membership) => membership.teamId),
});

/** The caller's own personnel id; recording always needs an active record. */
export function requireRecorder(context: WorkContext): string {
  requireCan(context, "workload.records.record");
  if (!context.personnelId) {
    throw denied("NO_PERSONNEL_RECORD", "บัญชีนี้ยังไม่เชื่อมกับข้อมูลบุคลากรที่ปฏิบัติงานอยู่ จึงบันทึกภาระงานไม่ได้");
  }
  return context.personnelId;
}

export async function requireOpenPeriod(tx: Tx, periodId: string) {
  await tx.$queryRaw`SELECT id FROM workload_periods WHERE id = ${periodId}::uuid FOR SHARE`;
  const period = await tx.workloadPeriod.findUnique({ where: { id: periodId } });
  if (period?.status !== "OPEN") {
    throw conflict("PERIOD_NOT_OPEN", "รอบประเมินนี้ไม่ได้เปิดรับบันทึก");
  }
  return period;
}

async function lockRecord(tx: Tx, recordId: string, context: WorkContext) {
  await tx.$queryRaw`SELECT id FROM workload_records WHERE id = ${recordId}::uuid FOR UPDATE`;
  const record = await tx.workloadRecord.findUnique({
    where: { id: recordId },
    include: accessInclude,
  });
  if (!record || !canViewRecord(context, recordShape(record))) throw recordNotFound();
  return record;
}

export type LockedRecord = Awaited<ReturnType<typeof lockRecord>>;

export function withLockedRecord<T>(
  recordId: string,
  context: WorkContext,
  run: (tx: Tx, record: LockedRecord) => Promise<T>,
): Promise<T> {
  return transaction(async (tx) => run(tx, await lockRecord(tx, recordId, context)));
}

/** Only the owner changes a record, and only while it is open to them. */
export function assertOwnerMayChange(context: WorkContext, record: LockedRecord): void {
  if (record.personnelId !== requireRecorder(context)) {
    throw denied("NOT_OWNER", "แก้ไขได้เฉพาะบันทึกภาระงานของตนเอง");
  }
  if (!recordCapabilities(record.status).editable) throw recordLocked();
}

export function auditWorkload(
  tx: Tx,
  actor: ActorContext,
  action: string,
  recordId: string,
  changes?: Prisma.InputJsonValue,
): Promise<void> {
  return auditRecord(tx, actor, action, "workload_record", recordId, changes);
}
