/** Thai display names and tag colours. Safe for client and server. */
import type {
  ApprovalStatus,
  AttachmentKind,
  ProjectStatus,
  TaskPriority,
  TaskStatus,
  WorkPlanStatus,
} from "@/generated/prisma/enums";

export const TASK_STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  DRAFT: "ฉบับร่าง",
  PENDING: "รอมอบหมาย",
  ASSIGNED: "มอบหมายแล้ว",
  IN_PROGRESS: "กำลังดำเนินการ",
  WAITING: "รอดำเนินการ",
  SUBMITTED: "ส่งงานแล้ว",
  REVIEWING: "กำลังตรวจ",
  REVISION_REQUIRED: "ส่งกลับแก้ไข",
  COMPLETED: "เสร็จสมบูรณ์",
  CANCELLED: "ยกเลิก",
};

export const TASK_STATUS_COLORS: Readonly<Record<TaskStatus, string>> = {
  DRAFT: "default",
  PENDING: "default",
  ASSIGNED: "cyan",
  IN_PROGRESS: "blue",
  WAITING: "gold",
  SUBMITTED: "purple",
  REVIEWING: "geekblue",
  REVISION_REQUIRED: "orange",
  COMPLETED: "green",
  CANCELLED: "default",
};

export const TASK_PRIORITY_LABELS: Readonly<Record<TaskPriority, string>> = {
  LOW: "ต่ำ",
  NORMAL: "ปกติ",
  HIGH: "สูง",
  URGENT: "เร่งด่วน",
};

export const TASK_PRIORITY_COLORS: Readonly<Record<TaskPriority, string>> = {
  LOW: "default",
  NORMAL: "blue",
  HIGH: "orange",
  URGENT: "red",
};

export const WORK_PLAN_STATUS_LABELS: Readonly<Record<WorkPlanStatus, string>> = {
  DRAFT: "ฉบับร่าง",
  ACTIVE: "ดำเนินการ",
  CLOSED: "ปิดแผน",
  CANCELLED: "ยกเลิก",
};

export const PROJECT_STATUS_LABELS: Readonly<Record<ProjectStatus, string>> = {
  PLANNING: "วางแผน",
  ACTIVE: "ดำเนินการ",
  ON_HOLD: "พักโครงการ",
  COMPLETED: "เสร็จสิ้น",
  CANCELLED: "ยกเลิก",
};

export const APPROVAL_STATUS_LABELS: Readonly<Record<ApprovalStatus, string>> = {
  PENDING: "รอตรวจ",
  APPROVED: "อนุมัติ",
  RETURNED: "ส่งกลับแก้ไข",
  CANCELLED: "ยกเลิก",
};

export const APPROVAL_STATUS_COLORS: Readonly<Record<ApprovalStatus, string>> = {
  PENDING: "gold",
  APPROVED: "green",
  RETURNED: "orange",
  CANCELLED: "default",
};

export const ATTACHMENT_KIND_LABELS: Readonly<Record<AttachmentKind, string>> = {
  EVIDENCE: "หลักฐาน",
  GENERAL: "ไฟล์ประกอบ",
};

export const TASK_FIELD_LABELS: Readonly<Record<string, string>> = {
  title: "ชื่องาน",
  description: "รายละเอียด",
  departmentId: "หน่วยงาน",
  teamId: "ทีม",
  projectId: "โครงการ",
  approvalWorkflowId: "ขั้นตอนอนุมัติ",
  priority: "ลำดับความสำคัญ",
  startDate: "วันเริ่มต้น",
  dueDate: "วันครบกำหนด",
  minEvidenceCount: "จำนวนหลักฐานขั้นต่ำ",
};
