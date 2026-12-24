import { Progress, Tag, type ProgressProps } from "antd";
import styles from "@/components/common/records.module.css";
import { formatThaiDateTime } from "@/lib/datetime/format";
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

/** From this share on, an open deadline is shown as close. */
const NEAR_PERCENT = 75;

function barLook(state: SlaState, percent: number): Pick<ProgressProps, "status" | "strokeColor"> {
  if (state === "BREACHED") return { status: "exception" };
  if (state === "MET") return { status: "success" };
  return { status: "normal", strokeColor: percent >= NEAR_PERCENT ? "#d46b08" : undefined };
}

/** One SLA milestone: its state, the share of time used, and its dates. */
export function SlaMilestone({
  label,
  state,
  percent,
  due,
  doneLabel,
  doneAt,
}: {
  label: string;
  state: SlaState;
  percent: number | null;
  due: Date | null;
  doneLabel: string;
  doneAt: Date | null;
}) {
  return (
    <div>
      <div className={styles.row}>
        <strong>{label}</strong>
        <SlaTag state={state} />
      </div>
      {percent === null ? null : (
        <Progress
          percent={percent}
          size="small"
          aria-label={`${label}: ใช้เวลาไป ${percent}%`}
          {...barLook(state, percent)}
        />
      )}
      <div className={styles.meta}>
        {due ? `กำหนด ${formatThaiDateTime(due)}` : "ไม่มีกำหนด"}
        {doneAt ? ` · ${doneLabel} ${formatThaiDateTime(doneAt)}` : null}
      </div>
    </div>
  );
}
