import type { PermissionCode } from "@/modules/identity/permissions";

/** One permission, or several of which any one grants access. */
export type PageRequirement = PermissionCode | readonly PermissionCode[];

const HELPDESK_PAGES: readonly PermissionCode[] = [
  "helpdesk.tickets.create",
  "helpdesk.tickets.read",
];

const WORKLOAD_PAGES: readonly PermissionCode[] = [
  "workload.records.record",
  "workload.records.read",
  "workload.records.verify",
];

/**
 * Page path → permission used by the proxy to deny early. Order matters: the
 * first match wins, so `/new` routes come before their module prefix. Pages and
 * Server Actions still enforce permissions against the database.
 */
const PAGE_PERMISSIONS: ReadonlyArray<readonly [RegExp, PageRequirement]> = [
  [/^\/system\/users(?:\/|$)/, "system.users.read"],
  [/^\/system\/roles(?:\/|$)/, "system.roles.read"],
  [/^\/system\/audit-logs(?:\/|$)/, "system.audit.read"],
  [/^\/system\/login-history(?:\/|$)/, "system.login_history.read"],
  [/^\/system\/health(?:\/|$)/, "system.health.read"],
  [/^\/system\/fiscal-years(?:\/|$)/, "system.fiscal_years.read"],
  [/^\/system\/master-data(?:\/|$)/, "system.master_data.read"],
  [/^\/organization\/departments\/new$/, "organization.departments.create"],
  [/^\/organization\/departments(?:\/|$)/, "organization.departments.read"],
  [/^\/organization\/positions\/new$/, "organization.positions.create"],
  [/^\/organization\/positions(?:\/|$)/, "organization.positions.read"],
  [/^\/organization\/teams\/new$/, "organization.teams.create"],
  [/^\/organization\/teams(?:\/|$)/, "organization.teams.read"],
  [/^\/organization\/personnel\/new$/, "organization.personnel.create"],
  [/^\/organization\/personnel(?:\/|$)/, "organization.personnel.read"],
  [/^\/work\/dashboard(?:\/|$)/, "work.tasks.read"],
  [/^\/work\/tasks\/new$/, "work.tasks.create"],
  [/^\/work\/tasks(?:\/|$)/, "work.tasks.read"],
  [/^\/work\/plans\/new$/, "work.plans.manage"],
  [/^\/work\/plans(?:\/|$)/, "work.plans.read"],
  [/^\/work\/projects\/new$/, "work.projects.manage"],
  [/^\/work\/projects(?:\/|$)/, "work.projects.read"],
  [/^\/work\/approval-workflows(?:\/|$)/, "work.workflows.manage"],
  [/^\/helpdesk\/tickets\/new$/, "helpdesk.tickets.create"],
  [/^\/helpdesk\/tickets(?:\/|$)/, HELPDESK_PAGES],
  [/^\/helpdesk\/settings(?:\/|$)/, "helpdesk.config.manage"],
  [/^\/assets\/registry\/new$/, "assets.registry.manage"],
  [/^\/assets\/(?:registry|reports)(?:\/|$)/, "assets.registry.read"],
  [/^\/assets\/settings(?:\/|$)/, "assets.reference.manage"],
  [/^\/laboratories\/rooms\/new$/, "labs.rooms.manage"],
  [/^\/laboratories(?:\/|$)/, "labs.rooms.read"],
  [/^\/infrastructure\/(?:systems|subnets)\/new$/, "infrastructure.systems.manage"],
  [/^\/infrastructure\/incidents\/new$/, "infrastructure.incidents.report"],
  [/^\/infrastructure(?:\/|$)/, "infrastructure.systems.read"],
  [/^\/budget\/plans\/new$/, "budget.plans.manage"],
  [/^\/budget\/(?:plans|reports)(?:\/|$)/, "budget.plans.read"],
  [/^\/budget\/categories(?:\/|$)/, "budget.categories.manage"],
  [/^\/workload\/records\/new$/, "workload.records.record"],
  [/^\/workload\/(?:records|reports)(?:\/|$)/, WORKLOAD_PAGES],
  [/^\/workload\/review(?:\/|$)/, "workload.records.verify"],
  [/^\/workload\/settings(?:\/|$)/, "workload.config.manage"],
  [/^\/dashboard(?:\/|$)/, "dashboard.view"],
];

export function requiredPagePermission(pathname: string): PageRequirement | undefined {
  return PAGE_PERMISSIONS.find(([pattern]) => pattern.test(pathname))?.[1];
}
