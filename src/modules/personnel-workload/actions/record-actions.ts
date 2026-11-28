"use server";

import type { ActionState } from "@/modules/identity/action-state";
import { formString } from "@/modules/identity/actions/action-helpers";
import { deleteEvidence } from "@/modules/personnel-workload/evidence-service";
import {
  cancelRecord,
  createRecord,
  decideRecord,
  submitRecord,
  updateRecord,
} from "@/modules/personnel-workload/record-service";
import { workloadDecisionSchema, workloadRecordSchema } from "@/modules/personnel-workload/schemas";
import { createAndOpen, formFields } from "@/modules/service-shared/actions";
import {
  parseInput,
  performAction,
  requireId,
  workRequest,
  type WorkRequest,
} from "@/modules/work-management/actions/helpers";

const RECORD = "workload.records.record";
const VERIFY = "workload.records.verify";

const RECORD_KEYS = [
  "periodId",
  "itemId",
  "activityDate",
  "title",
  "description",
  "quantity",
] as const;

/** A change that stays on the record page. */
function onRecord(
  formData: FormData,
  permission: typeof RECORD | typeof VERIFY,
  success: string,
  failure: string,
  run: (request: WorkRequest) => Promise<unknown>,
): Promise<ActionState> {
  const recordId = formString(formData, "recordId");

  return performAction(
    {
      success,
      failure,
      paths: () => [
        `/workload/records/${recordId}`,
        "/workload/records",
        "/workload/review",
        "/workload/reports",
      ],
    },
    async () => run(await workRequest(permission)),
  );
}

export async function createRecordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return createAndOpen(
    "ไม่สามารถบันทึกภาระงานได้",
    { list: "/workload/records", detail: (id) => `/workload/records/${id}?created=1` },
    async () => {
      const { actor, context } = await workRequest(RECORD);
      const input = parseInput(workloadRecordSchema, formFields(formData, RECORD_KEYS));
      return createRecord(input, actor, context);
    },
  );
}

export async function updateRecordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    RECORD,
    "บันทึกการแก้ไขแล้ว",
    "ไม่สามารถแก้ไขบันทึกได้",
    ({ actor, context }) => {
      const recordId = requireId(formData, "recordId");
      const input = parseInput(workloadRecordSchema, formFields(formData, RECORD_KEYS));
      return updateRecord(recordId, input, actor, context);
    },
  );
}

export async function submitRecordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(formData, RECORD, "ส่งตรวจแล้ว", "ไม่สามารถส่งตรวจได้", ({ actor, context }) =>
    submitRecord(requireId(formData, "recordId"), actor, context),
  );
}

export async function cancelRecordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(formData, RECORD, "ยกเลิกบันทึกแล้ว", "ไม่สามารถยกเลิกบันทึกได้", ({ actor, context }) =>
    cancelRecord(requireId(formData, "recordId"), actor, context),
  );
}

export async function decideRecordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(
    formData,
    VERIFY,
    "บันทึกผลการตรวจแล้ว",
    "ไม่สามารถบันทึกผลการตรวจได้",
    ({ actor, context }) => {
      const recordId = requireId(formData, "recordId");
      const input = parseInput(
        workloadDecisionSchema,
        formFields(formData, ["approvalId", "decision", "comment"]),
      );
      return decideRecord(recordId, input, actor, context);
    },
  );
}

export async function deleteEvidenceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return onRecord(formData, RECORD, "ลบหลักฐานแล้ว", "ไม่สามารถลบหลักฐานได้", ({ actor, context }) =>
    deleteEvidence(requireId(formData, "evidenceId"), actor, context),
  );
}
