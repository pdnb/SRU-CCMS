/** Approval history, attachments, comments and activity of one task. */
import { Button, Tag, Timeline } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { displayNameOf } from "@/modules/identity/access";
import {
  addCommentAction,
  deleteAttachmentAction,
} from "@/modules/work-management/actions/execution-actions";
import {
  APPROVAL_STATUS_COLORS,
  APPROVAL_STATUS_LABELS,
  ATTACHMENT_KIND_LABELS,
} from "@/modules/work-management/labels";
import type { TaskDetail } from "@/modules/work-management/task-query-service";
import type { TimelineKind } from "@/modules/work-management/timeline";
import { AttachmentUploadForm } from "../AttachmentUploadForm";
import { TextAreaField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";

export function TaskApprovals({ detail }: { detail: TaskDetail }) {
  if (detail.approvals.length === 0) {
    return <span className={styles.meta}>ยังไม่เคยส่งงานให้ตรวจ</span>;
  }

  return (
    <ol className={styles.items}>
      {detail.approvals.map((row) => (
        <li key={row.id} className={styles.item}>
          <div className={styles.row}>
            <strong>
              รอบที่ {row.round} · ขั้นที่ {row.stepOrder} {row.stepName}
            </strong>
            <Tag color={APPROVAL_STATUS_COLORS[row.status]}>
              {APPROVAL_STATUS_LABELS[row.status]}
            </Tag>
          </div>
          <div className={styles.meta}>
            ส่งโดย {displayNameOf(row.submittedBy)} เมื่อ {formatThaiDateTime(row.submittedAt)}
          </div>
          {row.decidedBy && row.decidedAt ? (
            <div className={styles.meta}>
              พิจารณาโดย {displayNameOf(row.decidedBy)} เมื่อ {formatThaiDateTime(row.decidedAt)}
            </div>
          ) : null}
          {row.comment ? <div className={styles.preWrap}>ความเห็น: {row.comment}</div> : null}
        </li>
      ))}
    </ol>
  );
}

const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export function TaskAttachments({ detail, viewerId }: { detail: TaskDetail; viewerId: string }) {
  const { actions, attachments, task } = detail;
  const kinds = [
    ...(actions.canUploadEvidence ? (["EVIDENCE"] as const) : []),
    ...(actions.canUploadGeneral ? (["GENERAL"] as const) : []),
  ];
  // The service re-checks; this only decides which delete buttons to show.
  const mayDelete = (uploaderId: string) =>
    actions.canEdit || (actions.canUploadGeneral && uploaderId === viewerId);

  return (
    <div className={styles.stack}>
      {attachments.length === 0 ? (
        <span className={styles.meta}>ยังไม่มีไฟล์แนบ</span>
      ) : (
        <ul className={styles.items}>
          {attachments.map((file) => (
            <li key={file.id} className={styles.item}>
              <div className={styles.row}>
                <span className={styles.preWrap}>
                  <Tag color={file.kind === "EVIDENCE" ? "green" : "default"}>
                    {ATTACHMENT_KIND_LABELS[file.kind]}
                  </Tag>
                  {file.originalName}
                </span>
                <span className={styles.row}>
                  <a href={`/api/attachments/${file.id}`} download>
                    <Button size="small">ดาวน์โหลด</Button>
                  </a>
                  {mayDelete(file.uploadedById) ? (
                    <ConfirmActionForm
                      action={deleteAttachmentAction}
                      fields={{ taskId: task.id, attachmentId: file.id }}
                      confirmText={`ยืนยันลบไฟล์ “${file.originalName}”?`}
                      label="ลบ"
                      size="small"
                      danger
                    />
                  ) : null}
                </span>
              </div>
              <div className={styles.meta}>
                {sizeLabel(file.sizeBytes)} · โดย {displayNameOf(file.uploadedBy)} เมื่อ{" "}
                {formatThaiDateTime(file.createdAt)}
              </div>
              <div className={styles.meta} title={file.sha256}>
                SHA-256 {file.sha256.slice(0, 16)}…
              </div>
            </li>
          ))}
        </ul>
      )}
      {kinds.length > 0 ? <AttachmentUploadForm taskId={task.id} kinds={[...kinds]} /> : null}
    </div>
  );
}

export function TaskComments({ detail }: { detail: TaskDetail }) {
  return (
    <div className={styles.stack}>
      {detail.comments.length === 0 ? (
        <span className={styles.meta}>ยังไม่มีความคิดเห็น</span>
      ) : (
        <ul className={styles.items}>
          {detail.comments.map((comment) => (
            <li key={comment.id} className={styles.item}>
              <div className={styles.meta}>
                {displayNameOf(comment.author)} · {formatThaiDateTime(comment.createdAt)}
              </div>
              <div className={styles.preWrap}>{comment.body}</div>
            </li>
          ))}
        </ul>
      )}
      {detail.actions.canComment ? (
        <ActionForm
          action={addCommentAction}
          fields={{ taskId: detail.task.id }}
          submitLabel="แสดงความคิดเห็น"
          resetOnSuccess
          primary={false}
          className={styles.form}
        >
          <TextAreaField
            id="comment-body"
            name="body"
            label="ความคิดเห็นใหม่"
            required
            maxLength={2000}
          />
        </ActionForm>
      ) : null}
    </div>
  );
}

const TIMELINE_COLORS: Record<TimelineKind, string> = {
  status: "blue",
  progress: "cyan",
  comment: "gray",
  approval: "green",
  attachment: "purple",
  assignment: "orange",
  change: "gray",
};

export function ActivityTimeline({
  entries,
}: {
  entries: Array<{
    id: string;
    color: string;
    title: string;
    note: string | null;
    actorName: string;
    at: Date;
  }>;
}) {
  if (entries.length === 0) return <span className={styles.meta}>ยังไม่มีกิจกรรม</span>;

  return (
    <Timeline
      items={entries.map((entry) => ({
        key: entry.id,
        color: entry.color,
        children: (
          <div>
            <div>{entry.title}</div>
            {entry.note ? <div className={styles.preWrap}>{entry.note}</div> : null}
            <div className={styles.meta}>
              {entry.actorName} · {formatThaiDateTime(entry.at)}
            </div>
          </div>
        ),
      }))}
    />
  );
}

export function TaskTimeline({ detail }: { detail: TaskDetail }) {
  return (
    <ActivityTimeline
      entries={detail.timeline.map((entry) => ({
        ...entry,
        color: TIMELINE_COLORS[entry.kind],
      }))}
    />
  );
}
