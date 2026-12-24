import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { RadioField, TextAreaField, TextField } from "@/components/common/fields";
import { RecordActions, type RecordAction } from "@/components/common/RecordActions";
import styles from "@/components/common/records.module.css";
import {
  decideApprovalAction,
  pauseTaskAction,
  reportProgressAction,
  startReviewAction,
  startTaskAction,
  submitTaskAction,
} from "@/modules/work-management/actions/execution-actions";
import {
  cancelTaskAction,
  publishTaskAction,
} from "@/modules/work-management/actions/task-actions";
import type { TaskDetail } from "@/modules/work-management/task-query-service";

const RESUME_LABELS: Partial<Record<TaskDetail["task"]["status"], string>> = {
  ASSIGNED: "เริ่มดำเนินการ",
  WAITING: "ดำเนินการต่อ",
  REVISION_REQUIRED: "เริ่มแก้ไขงาน",
};

export function TaskActions({ detail }: { detail: TaskDetail }) {
  const { task, actions, evidenceCount } = detail;
  const fields = { taskId: task.id };
  const form = { fields, className: styles.form };
  const startLabel = RESUME_LABELS[task.status] ?? "เริ่มดำเนินการ";
  const missing = Math.max(0, task.minEvidenceCount - evidenceCount);

  const progress: RecordAction = {
    key: "progress",
    label: "รายงานความคืบหน้า",
    offered: actions.canReportProgress,
    step: true,
    kind: "dialog",
    content: (
      <ActionForm {...form} action={reportProgressAction} submitLabel="บันทึกความคืบหน้า">
        <TextField
          id="progress-value"
          name="progress"
          label="ความคืบหน้า (%)"
          type="number"
          min={0}
          max={100}
          required
          defaultValue={task.progress}
        />
        <TextAreaField
          id="progress-note"
          name="note"
          label="รายละเอียดความคืบหน้า"
          required
          maxLength={2000}
        />
      </ActionForm>
    ),
  };
  const submit: RecordAction = {
    key: "submit",
    label: "ส่งงาน",
    offered: actions.canSubmit,
    step: true,
    kind: "dialog",
    content: (
      <div className={styles.stack}>
        {missing > 0 ? (
          <Alert type="warning" showIcon title={`ต้องแนบหลักฐานเพิ่มอีก ${missing} ไฟล์`} />
        ) : null}
        <ActionForm
          {...form}
          action={submitTaskAction}
          submitLabel="ส่งงานให้ตรวจ"
          confirmText="ยืนยันส่งงานให้ตรวจ? ระหว่างตรวจจะแก้ไขหลักฐานไม่ได้"
        >
          <TextAreaField id="submit-note" name="note" label="หมายเหตุถึงผู้ตรวจ" maxLength={2000} />
        </ActionForm>
      </div>
    ),
  };

  return (
    <RecordActions
      actions={[
        {
          key: "publish",
          label: "เผยแพร่งาน",
          offered: actions.canPublish,
          step: true,
          direct: true,
          kind: "dialog",
          content: <ActionForm {...form} action={publishTaskAction} submitLabel="เผยแพร่งาน" />,
        },
        {
          key: "start",
          label: startLabel,
          offered: actions.canStart,
          step: true,
          direct: true,
          kind: "dialog",
          content: <ActionForm {...form} action={startTaskAction} submitLabel={startLabel} />,
        },
        {
          // A new step of the approval starts with an empty form.
          key: `decision-${actions.decisionApprovalId}`,
          label: "ตรวจรับงาน",
          offered: Boolean(actions.decisionApprovalId),
          step: true,
          kind: "dialog",
          content: (
            <ActionForm
              {...form}
              action={decideApprovalAction}
              fields={{ ...fields, approvalId: actions.decisionApprovalId ?? "" }}
              submitLabel="บันทึกผลการตรวจ"
              confirmText="ยืนยันบันทึกผลการตรวจ? แก้ไขภายหลังไม่ได้"
            >
              <RadioField
                id="decision"
                name="decision"
                label="ผลการตรวจ"
                options={[
                  { value: "APPROVE", label: "อนุมัติ" },
                  { value: "RETURN", label: "ส่งกลับแก้ไข" },
                ]}
                required
              />
              <TextAreaField
                id="decision-comment"
                name="comment"
                label="ความเห็นของผู้ตรวจ"
                hint="จำเป็นเมื่อส่งกลับแก้ไข"
                maxLength={2000}
              />
            </ActionForm>
          ),
        },
        // Finished work is ready to hand in; until then, reporting comes first.
        ...(task.progress >= 100 ? [submit, progress] : [progress, submit]),
        {
          key: "review",
          label: "เริ่มตรวจงาน",
          offered: actions.canStartReview,
          kind: "dialog",
          content: (
            <ActionForm {...form} action={startReviewAction} submitLabel="เริ่มตรวจงาน">
              แจ้งผู้รับผิดชอบว่ากำลังตรวจงานนี้อยู่
            </ActionForm>
          ),
        },
        {
          key: "pause",
          label: "พักงาน (รอดำเนินการ)",
          offered: actions.canPause,
          kind: "dialog",
          content: (
            <ActionForm {...form} action={pauseTaskAction} submitLabel="บันทึกการพักงาน">
              <TextField id="pause-reason" name="reason" label="สาเหตุที่ต้องรอ" required />
            </ActionForm>
          ),
        },
        {
          key: "cancel",
          label: "ยกเลิกงาน",
          offered: actions.canCancel,
          danger: true,
          kind: "dialog",
          content: (
            <ActionForm
              {...form}
              action={cancelTaskAction}
              submitLabel="ยกเลิกงานนี้"
              confirmText="ยืนยันยกเลิกงาน? ไม่สามารถเปิดกลับได้"
              danger
            >
              <TextField id="cancel-reason" name="reason" label="เหตุผลการยกเลิก" required />
            </ActionForm>
          ),
        },
      ]}
    />
  );
}
