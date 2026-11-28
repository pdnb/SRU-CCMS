/**
 * One chronological activity stream assembled from the history tables and the
 * audit log, so nothing is stored twice. Pure.
 */
import type { ApprovalStatus, AttachmentKind, TaskStatus } from "@/generated/prisma/enums";
import { displayNameOf } from "@/modules/identity/access";
import {
  ATTACHMENT_KIND_LABELS,
  TASK_FIELD_LABELS,
  TASK_STATUS_LABELS,
} from "@/modules/work-management/labels";

export type TimelineKind =
  "status" | "progress" | "comment" | "approval" | "attachment" | "assignment" | "change";

export interface TimelineEntry {
  id: string;
  kind: TimelineKind;
  at: Date;
  actorName: string;
  title: string;
  note: string | null;
}

type Person = Parameters<typeof displayNameOf>[0];

export interface TimelineSource {
  statusHistory: ReadonlyArray<{
    id: string;
    fromStatus: TaskStatus | null;
    toStatus: TaskStatus;
    note: string | null;
    createdAt: Date;
    actor: Person;
  }>;
  updates: ReadonlyArray<{
    id: string;
    progressBefore: number;
    progressAfter: number;
    note: string;
    createdAt: Date;
    author: Person;
  }>;
  comments: ReadonlyArray<{ id: string; body: string; createdAt: Date; author: Person }>;
  approvals: ReadonlyArray<{
    id: string;
    round: number;
    stepName: string;
    status: ApprovalStatus;
    comment: string | null;
    decidedAt: Date | null;
    decidedBy: Person | null;
  }>;
  attachments: ReadonlyArray<{
    id: string;
    kind: AttachmentKind;
    originalName: string;
    createdAt: Date;
    uploadedBy: Person;
    deletedAt: Date | null;
    deletedBy: Person | null;
  }>;
  assignees: ReadonlyArray<{
    id: string;
    isPrimary: boolean;
    assignedAt: Date;
    assignedBy: Person;
    removedAt: Date | null;
    removedBy: Person | null;
    personnel: { displayName: string };
  }>;
}

export interface ChangeRecord {
  id: string;
  action: string;
  changes: unknown;
  createdAt: Date;
  actor: Person | null;
}

function describeChange(record: ChangeRecord): string {
  if (record.action === "work.task.updated") {
    const fields = Object.keys((record.changes ?? {}) as Record<string, unknown>).map(
      (key) => TASK_FIELD_LABELS[key] ?? key,
    );
    return `แก้ไขรายละเอียดงาน: ${fields.join(", ")}`;
  }

  const taskNo = (record.changes as { taskNo?: string } | null)?.taskNo;
  return record.action === "work.task.dependency_added"
    ? `เพิ่มงานที่ต้องทำก่อน${taskNo ? ` ${taskNo}` : ""}`
    : "นำงานที่ต้องทำก่อนออก";
}

export function buildTimeline(
  source: TimelineSource,
  changes: readonly ChangeRecord[],
): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  const add = (
    kind: TimelineKind,
    id: string,
    at: Date,
    actor: Person | null,
    title: string,
    note: string | null = null,
  ) =>
    entries.push({
      id: `${kind}:${id}`,
      kind,
      at,
      actorName: actor ? displayNameOf(actor) : "ระบบ",
      title,
      note,
    });

  for (const row of source.statusHistory) {
    const to = TASK_STATUS_LABELS[row.toStatus];
    const title = row.fromStatus
      ? `สถานะ: ${TASK_STATUS_LABELS[row.fromStatus]} → ${to}`
      : `สร้างงาน (${to})`;
    add("status", row.id, row.createdAt, row.actor, title, row.note);
  }
  for (const row of source.updates) {
    const title = `ความคืบหน้า ${row.progressBefore}% → ${row.progressAfter}%`;
    add("progress", row.id, row.createdAt, row.author, title, row.note);
  }
  for (const row of source.comments) {
    add("comment", row.id, row.createdAt, row.author, "แสดงความคิดเห็น", row.body);
  }
  for (const row of source.approvals) {
    if (!row.decidedAt) continue;
    const verdict = row.status === "APPROVED" ? "อนุมัติ" : "ส่งกลับแก้ไข";
    const title = `${verdict} ขั้น “${row.stepName}” (รอบที่ ${row.round})`;
    add("approval", row.id, row.decidedAt, row.decidedBy, title, row.comment);
  }
  for (const row of source.attachments) {
    const label = `${ATTACHMENT_KIND_LABELS[row.kind]} “${row.originalName}”`;
    add("attachment", row.id, row.createdAt, row.uploadedBy, `แนบ${label}`);
    if (row.deletedAt) {
      add("attachment", `${row.id}:removed`, row.deletedAt, row.deletedBy, `ลบ${label}`);
    }
  }
  for (const row of source.assignees) {
    const who = `${row.personnel.displayName}${row.isPrimary ? " (ผู้รับผิดชอบหลัก)" : ""}`;
    add("assignment", row.id, row.assignedAt, row.assignedBy, `มอบหมาย ${who}`);
    if (row.removedAt) {
      add("assignment", `${row.id}:removed`, row.removedAt, row.removedBy, `สิ้นสุดการมอบหมาย ${who}`);
    }
  }
  for (const record of changes) {
    add("change", record.id, record.createdAt, record.actor, describeChange(record));
  }

  const creation = new Set(
    source.statusHistory.filter((row) => row.fromStatus === null).map((row) => `status:${row.id}`),
  );
  const rank = (entry: TimelineEntry) => (creation.has(entry.id) ? 0 : 1);

  return entries.sort(
    (a, b) => a.at.getTime() - b.at.getTime() || rank(a) - rank(b) || a.id.localeCompare(b.id),
  );
}
