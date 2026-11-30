import { prisma } from "@/lib/db/prisma";

/**
 * Empties every non-reference table. TRUNCATE is required because work history
 * is protected by row-level append-only triggers.
 */
export async function resetDatabaseRows(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      api_tokens, notification_deliveries, notification_preferences, notifications, system_settings,
      kpi_reports, kpi_targets, kpi_periods, kpi_definitions, kpi_categories,
      maintenance_schedule_records, maintenance_schedules, duty_schedules, calendar_events,
      workload_approvals, workload_evidences, workload_records, workload_periods,
      workload_items, workload_groups, workload_categories, budget_transactions, budget_items,
      budget_plans, budget_categories, project_results, project_milestones,
      infrastructure_maintenance, infrastructure_incident_updates, infrastructure_incidents,
      ip_addresses, ip_subnets, infrastructure_systems, lab_usages, lab_inspections,
      lab_devices, laboratories, asset_maintenance, asset_status_history, asset_transfers,
      ticket_attachments, ticket_comments, ticket_histories, ticket_assignments, tickets,
      sla_policies, ticket_categories, assets, asset_categories, asset_locations,
      document_number_sequences,
      attachments, task_approvals, task_comments, task_updates, task_status_history,
      task_dependencies, task_assignees, tasks, task_number_sequences,
      approval_workflow_steps, approval_workflows, projects, work_plans,
      team_members, personnel_assignments, personnel, teams, positions, departments,
      fiscal_years, audit_logs, login_history, password_reset_tokens, user_roles,
      auth_accounts, user_profiles, users
    CASCADE
  `);
}

export const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

export const actorOf = (userId: string) => ({
  actorUserId: userId,
  ipAddress: "127.0.0.1",
  userAgent: "vitest",
});

export interface Member {
  userId: string;
  personnelId: string;
}

type Scope = "ALL" | "DEPARTMENT" | "TEAM" | "SELF";

export interface WorkWorld {
  departmentA: string;
  departmentB: string;
  teamA: string;
  workflowId: string;
  /** SUPER_ADMIN with ALL scope and no personnel record. */
  admin: string;
  /** DEPARTMENT_HEAD of department A. */
  head: Member;
  /** TEAM_LEADER who leads team A. */
  leader: Member;
  /** Two STAFF members of team A. */
  staff: Member;
  colleague: Member;
  /** STAFF in department B. */
  outsider: Member;
  /** DEPUTY_DIRECTOR with ALL scope. */
  deputy: Member;
}

let userSequence = 0;

export async function makeUser(
  roles: Array<[string, Scope]>,
  options: { departmentId?: string; teamId?: string; leads?: boolean } = {},
): Promise<Member> {
  userSequence += 1;
  const roleRows = await prisma.role.findMany({
    where: { code: { in: roles.map(([code]) => code) } },
  });
  const user = await prisma.user.create({
    data: {
      username: `work-user-${userSequence}`,
      profile: { create: { displayName: `ผู้ใช้ ${userSequence}` } },
      roles: {
        create: roles.map(([code, scope]) => ({
          roleId: roleRows.find((role) => role.code === code)!.id,
          scope,
        })),
      },
    },
  });
  const personnel = await prisma.personnel.create({
    data: {
      employeeCode: `W-${userSequence}`,
      firstName: "บุคลากร",
      lastName: `${userSequence}`,
      displayName: `บุคลากร ${userSequence}`,
      userId: user.id,
      assignments: options.departmentId
        ? { create: { departmentId: options.departmentId, startDate: day("2020-01-01") } }
        : undefined,
      teamMemberships: options.teamId
        ? {
            create: {
              teamId: options.teamId,
              role: options.leads ? "LEADER" : "MEMBER",
              startDate: day("2020-01-01"),
            },
          }
        : undefined,
    },
  });

  return { userId: user.id, personnelId: personnel.id };
}

export async function createWorkWorld(): Promise<WorkWorld> {
  await resetDatabaseRows();

  const departmentA = (await prisma.department.create({ data: { code: "DEPT_A", name: "งาน ก" } }))
    .id;
  const departmentB = (await prisma.department.create({ data: { code: "DEPT_B", name: "งาน ข" } }))
    .id;
  const teamA = (
    await prisma.team.create({ data: { code: "TEAM_A", name: "ทีม ก", departmentId: departmentA } })
  ).id;
  const workflow = await prisma.approvalWorkflow.create({
    data: {
      code: "STANDARD",
      name: "หัวหน้างานตรวจ",
      isDefault: true,
      steps: { create: { stepOrder: 1, name: "หัวหน้างาน", approverType: "SUPERVISOR" } },
    },
  });

  const admin = await makeUser([["SUPER_ADMIN", "ALL"]]);
  await prisma.personnel.delete({ where: { id: admin.personnelId } });

  const inTeam = { departmentId: departmentA, teamId: teamA };

  return {
    departmentA,
    departmentB,
    teamA,
    workflowId: workflow.id,
    admin: admin.userId,
    head: await makeUser([["DEPARTMENT_HEAD", "DEPARTMENT"]], { departmentId: departmentA }),
    leader: await makeUser([["TEAM_LEADER", "TEAM"]], { ...inTeam, leads: true }),
    staff: await makeUser([["STAFF", "SELF"]], inTeam),
    colleague: await makeUser([["STAFF", "SELF"]], inTeam),
    outsider: await makeUser([["STAFF", "SELF"]], { departmentId: departmentB }),
    deputy: await makeUser([["DEPUTY_DIRECTOR", "ALL"]]),
  };
}
