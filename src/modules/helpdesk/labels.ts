/** Thai display names and tag colours. Safe for client and server. */
import type { TicketHistoryAction, TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import type { SlaState } from "@/modules/helpdesk/sla";

export const TICKET_STATUS_LABELS: Readonly<Record<TicketStatus, string>> = {
  NEW: "เปิดใหม่",
  ASSIGNED: "มอบหมายแล้ว",
  IN_PROGRESS: "กำลังดำเนินการ",
  WAITING: "รอข้อมูล/อะไหล่",
  RESOLVED: "แก้ไขแล้ว รอยืนยัน",
  CLOSED: "ปิดเรื่อง",
  CANCELLED: "ยกเลิก",
};

export const TICKET_STATUS_COLORS: Readonly<Record<TicketStatus, string>> = {
  NEW: "gold",
  ASSIGNED: "cyan",
  IN_PROGRESS: "blue",
  WAITING: "orange",
  RESOLVED: "purple",
  CLOSED: "green",
  CANCELLED: "default",
};

export const PRIORITY_LABELS: Readonly<Record<TicketPriority, string>> = {
  LOW: "ต่ำ",
  NORMAL: "ปกติ",
  HIGH: "สูง",
  URGENT: "เร่งด่วน",
};

export const PRIORITY_COLORS: Readonly<Record<TicketPriority, string>> = {
  LOW: "default",
  NORMAL: "blue",
  HIGH: "orange",
  URGENT: "red",
};

export const HISTORY_ACTION_LABELS: Readonly<Record<TicketHistoryAction, string>> = {
  CREATED: "แจ้งเรื่อง",
  STATUS: "เปลี่ยนสถานะ",
  ASSIGNED: "มอบหมาย",
  ESCALATED: "ยกระดับ",
  RECLASSIFIED: "จัดประเภทใหม่",
};

export const SLA_STATE_LABELS: Readonly<Record<SlaState, string>> = {
  NONE: "ไม่มีกำหนด",
  MET: "ทันกำหนด",
  PENDING: "อยู่ในกำหนด",
  PAUSED: "หยุดนับเวลา",
  BREACHED: "เกินกำหนด",
};

export const SLA_STATE_COLORS: Readonly<Record<SlaState, string>> = {
  NONE: "default",
  MET: "green",
  PENDING: "blue",
  PAUSED: "gold",
  BREACHED: "red",
};
