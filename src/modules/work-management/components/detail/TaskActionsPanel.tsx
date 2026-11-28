import type { ReactElement } from "react";
import { Alert, Divider } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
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
import { TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";

const RESUME_LABELS: Partial<Record<TaskDetail["task"]["status"], string>> = {
  ASSIGNED: "เริ่มดำเนินการ",
  WAITING: "ดำเนินการต่อ",
  REVISION_REQUIRED: "เริ่มแก้ไขงาน",
};

export function TaskActionsPanel({ detail }: { detail: TaskDetail }) {
  const { task, actions, evidenceCount } = detail;
  const fields = { taskId: task.id };
  // Keyed by action so a form keeps its feedback when its neighbours change.
  const sections: ReactElement[] = [];

  if (actions.canPublish) {
    sections.push(
      <ActionForm
        key="publish"
        action={publishTaskAction}
        fields={fields}
        submitLabel="เผยแพร่งาน"
      />,
    );
  }
  if (actions.canStart) {
    sections.push(
      <ActionForm
        key="start"
        action={startTaskAction}
        fields={fields}
        submitLabel={RESUME_LABELS[task.status] ?? "เริ่มดำเนินการ"}
      />,
    );
  }
  if (actions.canReportProgress) {
    sections.push(
      <ActionForm
        key="progress"
        action={reportProgressAction}
        fields={fields}
        submitLabel="บันทึกความคืบหน้า"
        resetOnSuccess
        className={styles.form}
      >
        <TextField
          // Remounts when progress changes so the default stays current.
          key={task.progress}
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
      </ActionForm>,
    );
  }
  if (actions.canSubmit) {
    const missing = Math.max(0, task.minEvidenceCount - evidenceCount);
    sections.push(
      <div key="submit" className={styles.form}>
        {missing > 0 ? (
          <Alert type="warning" showIcon message={`ต้องแนบหลักฐานเพิ่มอีก ${missing} ไฟล์`} />
        ) : null}
        <ActionForm
          action={submitTaskAction}
          fields={fields}
          submitLabel="ส่งงานให้ตรวจ"
          confirmText="ยืนยันส่งงานให้ตรวจ? ระหว่างตรวจจะแก้ไขหลักฐานไม่ได้"
          className={styles.form}
        >
          <TextAreaField id="submit-note" name="note" label="หมายเหตุถึงผู้ตรวจ" maxLength={2000} />
        </ActionForm>
      </div>,
    );
  }
  if (actions.canPause) {
    sections.push(
      <ActionForm
        key="pause"
        action={pauseTaskAction}
        fields={fields}
        submitLabel="พักงาน (รอดำเนินการ)"
        primary={false}
        className={styles.form}
      >
        <TextField id="pause-reason" name="reason" label="สาเหตุที่ต้องรอ" required />
      </ActionForm>,
    );
  }
  if (actions.canStartReview) {
    sections.push(
      <ActionForm
        key="review"
        action={startReviewAction}
        fields={fields}
        submitLabel="เริ่มตรวจงาน"
        primary={false}
      />,
    );
  }
  if (actions.decisionApprovalId) {
    sections.push(
      <ActionForm
        // A new step starts with an empty form.
        key={`decision-${actions.decisionApprovalId}`}
        action={decideApprovalAction}
        fields={{ ...fields, approvalId: actions.decisionApprovalId }}
        submitLabel="บันทึกผลการตรวจ"
        confirmText="ยืนยันบันทึกผลการตรวจ? แก้ไขภายหลังไม่ได้"
        className={styles.form}
      >
        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>ผลการตรวจ</legend>
          <label className={styles.check}>
            <input type="radio" name="decision" value="APPROVE" required />
            อนุมัติ
          </label>
          <label className={styles.check}>
            <input type="radio" name="decision" value="RETURN" required />
            ส่งกลับแก้ไข
          </label>
        </fieldset>
        <TextAreaField
          id="decision-comment"
          name="comment"
          label="ความเห็นของผู้ตรวจ"
          hint="จำเป็นเมื่อส่งกลับแก้ไข"
          maxLength={2000}
        />
      </ActionForm>,
    );
  }
  if (actions.canCancel) {
    sections.push(
      <details key="cancel" className={styles.disclosure}>
        <summary>ยกเลิกงาน</summary>
        <ActionForm
          action={cancelTaskAction}
          fields={fields}
          submitLabel="ยกเลิกงานนี้"
          confirmText="ยืนยันยกเลิกงาน? ไม่สามารถเปิดกลับได้"
          danger
          primary={false}
          className={styles.form}
        >
          <TextField id="cancel-reason" name="reason" label="เหตุผลการยกเลิก" required />
        </ActionForm>
      </details>,
    );
  }

  if (sections.length === 0) {
    return <span className={styles.meta}>ไม่มีการดำเนินการสำหรับคุณในสถานะนี้</span>;
  }

  return (
    <div>
      {sections.map((section, index) => (
        <div key={section.key}>
          {index > 0 ? <Divider style={{ margin: "16px 0" }} /> : null}
          {section}
        </div>
      ))}
    </div>
  );
}
