/** Incident status rules (ADR-0007 §6). Pure. */
import type { IncidentStatus } from "@/generated/prisma/enums";

const TRANSITIONS: Readonly<Record<IncidentStatus, readonly IncidentStatus[]>> = {
  OPEN: ["INVESTIGATING", "RESOLVED", "CANCELLED"],
  INVESTIGATING: ["RESOLVED", "CANCELLED"],
  RESOLVED: ["INVESTIGATING", "CLOSED"],
  CLOSED: [],
  CANCELLED: [],
};

export const ACTIVE_INCIDENT_STATUSES: readonly IncidentStatus[] = ["OPEN", "INVESTIGATING"];

export function canTransitionIncident(from: IncidentStatus, to: IncidentStatus): boolean {
  return TRANSITIONS[from].includes(to);
}
