/**
 * Who sees and manages calendar records (ADR-0009 §1–3). Pure; services and
 * pages share these rules.
 */
import type { Prisma } from "@/generated/prisma/client";
import type { CalendarVisibility } from "@/generated/prisma/enums";
import { canActOnDepartment, NO_MATCH_ID } from "@/modules/service-shared/records";
import { can, scopeFor, type WorkContext } from "@/modules/work-management/access";

export interface EventShape {
  visibility: CalendarVisibility;
  departmentId: string | null;
}

/** Organisation events affect everyone, so only organisation-wide managers own them. */
export function canManageEvent(context: WorkContext, event: EventShape): boolean {
  if (!can(context, "calendar.events.manage")) return false;
  if (event.departmentId === null) return scopeFor(context, "calendar.events.manage") === "ALL";
  return canActOnDepartment(context, "calendar.events.manage", event.departmentId);
}

/**
 * `memberOf` is the viewer's own department and its parents: an event of a
 * department is addressed to everyone working under it.
 */
export function visibleEventWhere(
  context: WorkContext,
  memberOf: readonly string[],
): Prisma.CalendarEventWhereInput {
  if (!can(context, "calendar.events.read")) return { id: NO_MATCH_ID };

  const scopes = [
    scopeFor(context, "calendar.events.read"),
    scopeFor(context, "calendar.events.manage"),
  ];
  if (scopes.includes("ALL")) return {};

  const departmentIds = [
    ...memberOf,
    ...(scopes.includes("DEPARTMENT") ? context.departmentIds : []),
  ];

  return {
    OR: [
      { visibility: "ORGANIZATION" },
      { createdById: context.userId },
      { departmentId: { in: departmentIds } },
    ],
  };
}

/** The unit and current teams of the person to be rostered. */
export interface RosterShape {
  departmentId: string;
  teamIds: readonly string[];
}

export function canRoster(context: WorkContext, person: RosterShape): boolean {
  switch (scopeFor(context, "calendar.duties.manage")) {
    case "ALL":
      return true;
    case "DEPARTMENT":
      return context.departmentIds.includes(person.departmentId);
    case "TEAM":
      return person.teamIds.some((teamId) => context.ledTeamIds.includes(teamId));
    default:
      return false;
  }
}

export interface ScheduleShape {
  /** The current department of the asset or system. */
  departmentId: string;
  assigneePersonnelId: string | null;
}

const isScheduleAssignee = (context: WorkContext, schedule: ScheduleShape): boolean =>
  context.personnelId !== null && schedule.assigneePersonnelId === context.personnelId;

export function canViewSchedule(context: WorkContext, schedule: ScheduleShape): boolean {
  if (!can(context, "maintenance.schedules.read")) return false;
  return (
    isScheduleAssignee(context, schedule) ||
    canActOnDepartment(context, "maintenance.schedules.read", schedule.departmentId)
  );
}

export const canManageSchedule = (context: WorkContext, schedule: ScheduleShape): boolean =>
  canActOnDepartment(context, "maintenance.schedules.manage", schedule.departmentId);

/** The perform permission alone never records another person's work. */
export const canPerformSchedule = (context: WorkContext, schedule: ScheduleShape): boolean =>
  canManageSchedule(context, schedule) ||
  (can(context, "maintenance.schedules.perform") && isScheduleAssignee(context, schedule));

export function scheduleDepartmentWhere(
  departmentIds: readonly string[],
): Prisma.MaintenanceScheduleWhereInput {
  const ids = [...departmentIds];
  return {
    OR: [{ asset: { departmentId: { in: ids } } }, { system: { departmentId: { in: ids } } }],
  };
}

/** Database form of `canViewSchedule`. */
export function visibleScheduleWhere(context: WorkContext): Prisma.MaintenanceScheduleWhereInput {
  if (!can(context, "maintenance.schedules.read")) return { id: NO_MATCH_ID };

  const scope = scopeFor(context, "maintenance.schedules.read");
  if (scope === "ALL") return {};

  const any: Prisma.MaintenanceScheduleWhereInput[] = [
    { assigneePersonnelId: context.personnelId ?? NO_MATCH_ID },
  ];
  if (scope === "DEPARTMENT") any.push(scheduleDepartmentWhere(context.departmentIds));

  return { OR: any };
}
