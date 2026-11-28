import { Tag } from "antd";
import {
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  SLA_STATE_COLORS,
  SLA_STATE_LABELS,
  TICKET_STATUS_COLORS,
  TICKET_STATUS_LABELS,
} from "@/modules/helpdesk/labels";
import type { SlaState } from "@/modules/helpdesk/sla";
import type { TicketPriority, TicketStatus } from "@/generated/prisma/enums";

export const TicketStatusTag = ({ status }: { status: TicketStatus }) => (
  <Tag color={TICKET_STATUS_COLORS[status]}>{TICKET_STATUS_LABELS[status]}</Tag>
);

export const TicketPriorityTag = ({ priority }: { priority: TicketPriority }) => (
  <Tag color={PRIORITY_COLORS[priority]}>{PRIORITY_LABELS[priority]}</Tag>
);

export const SlaTag = ({ state }: { state: SlaState }) => (
  <Tag color={SLA_STATE_COLORS[state]}>{SLA_STATE_LABELS[state]}</Tag>
);
