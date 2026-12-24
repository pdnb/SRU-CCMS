import { ActionForm } from "@/components/common/ActionForm";
import { toOptions, type Option } from "@/components/common/field-utils";
import { RateField, SelectField, TextAreaField, TextField } from "@/components/common/fields";
import { RecordActions, type RecordAction } from "@/components/common/RecordActions";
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

const RATING_LEVELS = ["ไม่พอใจ", "ควรปรับปรุง", "ปานกลาง", "ดี", "ดีมาก"];

/** What the viewer can do with a ticket, following `detail.can`. */
export function TicketActions({
  detail,
  assignees,
  categories,
}: {
  detail: TicketDetail;
  assignees: Option[];
  categories: Option[];
}) {
  const { ticket, can } = detail;
  const form = { fields: { ticketId: ticket.id }, className: styles.form };
  const unassigned = !detail.assigneeName;

  const actions: RecordAction[] = [
    {
      key: "assign",
      label: unassigned ? "มอบหมายผู้รับผิดชอบ" : "เปลี่ยนผู้รับผิดชอบ",
      offered: can.assign,
      step: unassigned,
      kind: "dialog",
      content: (
        <ActionForm
          {...form}
          action={assignTicketAction}
          submitLabel={unassigned ? "มอบหมาย" : "บันทึกผู้รับผิดชอบ"}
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
      ),
    },
    {
      key: "start",
      label: "เริ่มดำเนินการ",
      offered: can.start,
      step: true,
      direct: true,
      kind: "dialog",
      content: <ActionForm {...form} action={startTicketAction} submitLabel="เริ่มดำเนินการ" />,
    },
    {
      key: "resume",
      label: "ดำเนินการต่อ",
      offered: can.resume,
      step: true,
      direct: true,
      kind: "dialog",
      content: <ActionForm {...form} action={resumeTicketAction} submitLabel="ดำเนินการต่อ" />,
    },
    {
      key: "resolve",
      label: "บันทึกผลการแก้ไข",
      offered: can.resolve,
      step: true,
      kind: "dialog",
      content: (
        <ActionForm {...form} action={resolveTicketAction} submitLabel="บันทึกว่าแก้ไขแล้ว">
          <TextAreaField id="resolution" name="resolution" label="วิธีแก้ไข" required />
        </ActionForm>
      ),
    },
    {
      key: "confirm",
      label: "ยืนยันผลการแก้ไข",
      offered: can.confirm,
      step: true,
      kind: "dialog",
      content: (
        <ActionForm {...form} action={confirmTicketAction} submitLabel="ยืนยันว่าใช้งานได้ ปิดเรื่อง">
          <RateField id="rating" name="rating" label="ความพึงพอใจ" levels={RATING_LEVELS} required />
          <TextAreaField id="confirm-comment" name="comment" label="ความเห็นเพิ่มเติม" />
        </ActionForm>
      ),
    },
    {
      key: "reject",
      label: "ยังพบปัญหา ส่งกลับให้ดำเนินการต่อ",
      offered: can.reject,
      kind: "dialog",
      content: (
        <ActionForm {...form} action={rejectResolutionAction} submitLabel="ส่งกลับ">
          <TextAreaField id="reject-reason" name="reason" label="ปัญหาที่ยังพบ" required />
        </ActionForm>
      ),
    },
    {
      key: "pause",
      label: "พักเรื่อง (หยุดนับเวลา SLA)",
      offered: can.pause,
      kind: "dialog",
      content: (
        <ActionForm {...form} action={pauseTicketAction} submitLabel="บันทึกสถานะรอ">
          <TextField
            id="pause-reason"
            name="reason"
            label="สาเหตุที่ต้องรอ"
            hint="เช่น รอข้อมูลจากผู้แจ้ง หรือรออะไหล่"
            required
          />
        </ActionForm>
      ),
    },
    {
      key: "reclassify",
      label: "เปลี่ยนหมวดหมู่หรือความสำคัญ",
      offered: can.reclassify,
      content: (
        <ActionForm {...form} action={reclassifyTicketAction} submitLabel="บันทึกการจัดประเภท">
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
      ),
    },
    {
      key: "escalate",
      label: "ยกระดับเรื่อง (Escalation)",
      offered: can.escalate,
      kind: "dialog",
      content: (
        <ActionForm {...form} action={escalateTicketAction} submitLabel="ยกระดับ">
          <TextField id="escalate-reason" name="reason" label="เหตุผล" required />
        </ActionForm>
      ),
    },
    {
      key: "close",
      label: "ปิดเรื่องโดยไม่มีการยืนยันจากผู้แจ้ง",
      offered: can.closeWithoutConfirmation,
      danger: true,
      kind: "dialog",
      content: (
        <ActionForm
          {...form}
          action={closeWithoutConfirmationAction}
          submitLabel="ปิดเรื่อง"
          confirmText="ปิดเรื่องโดยไม่มีการยืนยันจากผู้แจ้งใช่หรือไม่"
        >
          <TextAreaField id="close-reason" name="reason" label="เหตุผล" required />
        </ActionForm>
      ),
    },
    {
      key: "cancel",
      label: "ยกเลิกเรื่อง",
      offered: can.cancel,
      danger: true,
      kind: "dialog",
      content: (
        <ActionForm
          {...form}
          action={cancelTicketAction}
          submitLabel="ยืนยันยกเลิกเรื่อง"
          confirmText="ยืนยันการยกเลิกเรื่องนี้ใช่หรือไม่"
          danger
        >
          <TextField id="cancel-reason" name="reason" label="เหตุผล" required />
        </ActionForm>
      ),
    },
  ];

  return <RecordActions actions={actions} />;
}
