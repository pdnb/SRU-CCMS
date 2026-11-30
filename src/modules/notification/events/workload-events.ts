/** Notifications raised by workload submission and verification. */
import "server-only";
import { notify } from "@/modules/notification/notify";
import { usersOfPersonnel, usersWho } from "@/modules/notification/recipients";
import { verifyBlockReason } from "@/modules/personnel-workload/access";
import { accessInclude, recordShape } from "@/modules/personnel-workload/record-transaction";
import type { Tx } from "@/modules/service-shared/records";

const loadRecord = (tx: Tx, recordId: string) =>
  tx.workloadRecord.findUniqueOrThrow({ where: { id: recordId }, include: accessInclude });

const about = (record: { id: string; title: string }) => ({
  body: record.title,
  linkPath: `/workload/records/${record.id}`,
  entityType: "workload_record",
  entityId: record.id,
});

export async function notifyWorkloadSubmitted(tx: Tx, recordId: string, actorUserId: string) {
  const record = await loadRecord(tx, recordId);
  const shape = recordShape(record);

  await notify(tx, {
    ...about(record),
    type: "WORKLOAD_SUBMITTED",
    title: "มีภาระงานรอตรวจรับ",
    recipients: await usersWho(
      tx,
      "workload.records.verify",
      (context) => verifyBlockReason(context, shape, actorUserId) === null,
    ),
    actorUserId,
  });
}

const OUTCOME_TITLES = {
  VERIFIED: "ภาระงานได้รับการรับรอง",
  RETURNED: "ภาระงานถูกส่งกลับให้แก้ไข",
  REJECTED: "ภาระงานไม่ได้รับการรับรอง",
} as const;

export async function notifyWorkloadDecided(
  tx: Tx,
  recordId: string,
  outcome: keyof typeof OUTCOME_TITLES,
  actorUserId: string,
) {
  const record = await loadRecord(tx, recordId);

  await notify(tx, {
    ...about(record),
    type: "WORKLOAD_DECIDED",
    title: OUTCOME_TITLES[outcome],
    recipients: await usersOfPersonnel(tx, [record.personnelId]),
    actorUserId,
  });
}
