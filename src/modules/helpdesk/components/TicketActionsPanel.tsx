import { Divider } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import {
  SelectField,
  TextAreaField,
  TextField,
  toOptions,
  type Option,
} from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import {
  assignTicketAction,
  cancelTicketAction,
  closeWithoutConfirmationAction,
  confirmTicketAction,
  escalateTicketAction,
  pauseTicketAction,
  reclassifyTicketAction,
  rejectResolutionAction,
  resolveTicketAction,
  resumeTicketAction,
  startTicketAction,
} from "@/modules/helpdesk/actions/ticket-actions";
import { PRIORITY_LABELS } from "@/modules/helpdesk/labels";
import type { TicketDetail } from "@/modules/helpdesk/ticket-query-service";

const RATINGS: Option[] = [
  { value: "5", label: "5 — ดีมาก" },
  { value: "4", label: "4 — ดี" },
  { value: "3", label: "3 — ปานกลาง" },
  { value: "2", label: "2 — ควรปรับปรุง" },
  { value: "1", label: "1 — ไม่พอใจ" },
];

function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className={styles.disclosure}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

/** Controls follow `detail.can`; every action is authorized again on the server. */
export function TicketActionsPanel({
  detail,
  assignees,
  categories,
}: {
  detail: TicketDetail;
  assignees: Option[];
  categories: Option[];
}) {
  const { ticket, can } = detail;
  const fields = { ticketId: ticket.id };
  const form = { fields, className: styles.form };
  const nothing =
    !can.assign &&
    !can.start &&
    !can.pause &&
    !can.resume &&
    !can.resolve &&
    !can.escalate &&
    !can.confirm &&
    !can.reject &&
    !can.closeWithoutConfirmation &&
    !can.cancel;

  if (nothing) return <span className={styles.meta}>ไม่มีการดำเนินการที่คุณทำได้ในขณะนี้</span>;

  return (
    <div className={styles.stack}>
      {can.start ? (
        <ActionForm {...form} action={startTicketAction} submitLabel="เริ่มดำเนินการ" />
      ) : null}
      {can.resume ? (
        <ActionForm {...form} action={resumeTicketAction} submitLabel="ดำเนินการต่อ" />
      ) : null}
      {can.resolve ? (
        <ActionForm {...form} action={resolveTicketAction} submitLabel="บันทึกว่าแก้ไขแล้ว">
          <TextAreaField id="resolution" name="resolution" label="วิธีแก้ไข" required />
        </ActionForm>
      ) : null}
      {can.pause ? (
        <Disclosure title="พักเรื่องเพื่อรอข้อมูลหรืออะไหล่ (หยุดนับเวลา SLA)">
          <ActionForm
            {...form}
            action={pauseTicketAction}
            submitLabel="บันทึกสถานะรอ"
            primary={false}
          >
            <TextField id="pause-reason" name="reason" label="สาเหตุที่ต้องรอ" required />
          </ActionForm>
        </Disclosure>
      ) : null}

      {can.confirm ? (
        <ActionForm {...form} action={confirmTicketAction} submitLabel="ยืนยันว่าใช้งานได้ ปิดเรื่อง">
          <SelectField
            id="rating"
            name="rating"
            label="ความพึงพอใจ"
            options={RATINGS}
            emptyLabel="เลือกคะแนน"
            required
          />
          <TextAreaField id="confirm-comment" name="comment" label="ความเห็นเพิ่มเติม" />
        </ActionForm>
      ) : null}
      {can.reject ? (
        <Disclosure title="ยังพบปัญหา ส่งกลับให้ดำเนินการต่อ">
          <ActionForm {...form} action={rejectResolutionAction} submitLabel="ส่งกลับ" danger>
            <TextAreaField id="reject-reason" name="reason" label="ปัญหาที่ยังพบ" required />
          </ActionForm>
        </Disclosure>
      ) : null}
      {can.closeWithoutConfirmation ? (
        <Disclosure title="ปิดเรื่องโดยไม่มีการยืนยันจากผู้แจ้ง">
          <ActionForm
            {...form}
            action={closeWithoutConfirmationAction}
            submitLabel="ปิดเรื่อง"
            confirmText="ปิดเรื่องโดยไม่มีการยืนยันจากผู้แจ้งใช่หรือไม่"
            primary={false}
          >
            <TextAreaField id="close-reason" name="reason" label="เหตุผล" required />
          </ActionForm>
        </Disclosure>
      ) : null}

      {can.assign ? (
        <>
          <Divider style={{ margin: 0 }} />
          <ActionForm
            {...form}
            action={assignTicketAction}
            submitLabel={detail.assigneeName ? "เปลี่ยนผู้รับผิดชอบ" : "มอบหมาย"}
            primary={!detail.assigneeName}
          >
            <SelectField
              id="assignee"
              name="personnelId"
              label="ผู้รับผิดชอบ"
              options={assignees}
              emptyLabel="เลือกบุคลากร"
              defaultValue={detail.assigneePersonnelId ?? ""}
              required
            />
            <TextField id="assign-note" name="note" label="หมายเหตุถึงผู้รับผิดชอบ" maxLength={500} />
          </ActionForm>
        </>
      ) : null}
      {can.reclassify ? (
        <Disclosure title="เปลี่ยนหมวดหมู่หรือความสำคัญ">
          <ActionForm
            {...form}
            action={reclassifyTicketAction}
            submitLabel="บันทึกการจัดประเภท"
            primary={false}
          >
            <SelectField
              id="reclass-category"
              name="categoryId"
              label="หมวดหมู่"
              options={categories}
              defaultValue={ticket.categoryId}
            />
            <SelectField
              id="reclass-priority"
              name="priority"
              label="ความสำคัญ"
              options={toOptions(PRIORITY_LABELS)}
              defaultValue={ticket.priority}
            />
            <TextField id="reclass-reason" name="reason" label="เหตุผล" required />
          </ActionForm>
        </Disclosure>
      ) : null}
      {can.escalate ? (
        <Disclosure title="ยกระดับเรื่อง (Escalation)">
          <ActionForm
            {...form}
            action={escalateTicketAction}
            submitLabel="ยกระดับ"
            primary={false}
            resetOnSuccess
          >
            <TextField id="escalate-reason" name="reason" label="เหตุผล" required />
          </ActionForm>
        </Disclosure>
      ) : null}
      {can.cancel ? (
        <Disclosure title="ยกเลิกเรื่อง">
          <ActionForm
            {...form}
            action={cancelTicketAction}
            submitLabel="ยกเลิกเรื่อง"
            confirmText="ยืนยันการยกเลิกเรื่องนี้ใช่หรือไม่"
            danger
          >
            <TextField id="cancel-reason" name="reason" label="เหตุผล" required />
          </ActionForm>
        </Disclosure>
      ) : null}
    </div>
  );
}
