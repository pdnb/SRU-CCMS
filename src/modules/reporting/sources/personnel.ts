/**
 * Work per person in a fiscal year. A column is blank, not zero, when the viewer
 * may not read that module.
 */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { visibleTicketWhere } from "@/modules/helpdesk/access";
import { visibleRecordWhere } from "@/modules/personnel-workload/access";
import { sumMoney } from "@/modules/project-budget/rules";
import type { ReportColumn } from "@/modules/reporting/model";
import { inUnit, type ReportScope } from "@/modules/reporting/report-scope";
import { can, visibleTaskWhere, type WorkContext } from "@/modules/work-management/access";

interface Figures {
  tasks: number;
  tickets: number;
  scores: string[];
}

export async function fetchPersonnel(scope: ReportScope, context: WorkContext) {
  const may = {
    tasks: can(context, "work.tasks.read"),
    tickets: can(context, "helpdesk.tickets.read"),
    workload: can(context, "workload.records.read"),
  };
  const unit = inUnit(scope.departmentIds);

  const [assignments, tickets, records] = await Promise.all([
    may.tasks
      ? prisma.taskAssignee.findMany({
          where: {
            removedAt: null,
            task: {
              AND: [
                visibleTaskWhere(context),
                { ...unit, status: "COMPLETED", completedAt: scope.window.instants },
              ],
            },
          },
          select: { personnelId: true },
        })
      : [],
    may.tickets
      ? prisma.ticket.findMany({
          where: {
            AND: [
              visibleTicketWhere(context),
              { ...unit, resolvedAt: scope.window.instants, status: { not: "CANCELLED" } },
            ],
          },
          // Credit goes to the person whose account resolved the ticket.
          select: { resolvedBy: { select: { personnel: { select: { id: true } } } } },
        })
      : [],
    may.workload
      ? prisma.workloadRecord.findMany({
          where: {
            AND: [
              visibleRecordWhere(context),
              { ...unit, status: "VERIFIED", period: { fiscalYearId: scope.fiscalYear.id } },
            ],
          },
          select: { personnelId: true, totalScore: true },
        })
      : [],
  ]);

  const figures = new Map<string, Figures>();
  const of = (personnelId: string): Figures => {
    let entry = figures.get(personnelId);
    if (!entry) figures.set(personnelId, (entry = { tasks: 0, tickets: 0, scores: [] }));
    return entry;
  };
  for (const row of assignments) of(row.personnelId).tasks += 1;
  for (const row of tickets) {
    const id = row.resolvedBy?.personnel?.id;
    if (id) of(id).tickets += 1;
  }
  for (const row of records) of(row.personnelId).scores.push(row.totalScore.toFixed(2));

  const people = await prisma.personnel.findMany({
    where: { id: { in: [...figures.keys()] } },
    select: {
      id: true,
      employeeCode: true,
      displayName: true,
      assignments: {
        where: { endDate: null },
        select: { department: { select: { name: true } } },
      },
    },
    orderBy: [{ displayName: "asc" }, { employeeCode: "asc" }],
  });

  return people.map((person) => {
    const entry = figures.get(person.id)!;
    return {
      employeeCode: person.employeeCode,
      name: person.displayName,
      department: person.assignments[0]?.department.name ?? null,
      tasksCompleted: may.tasks ? entry.tasks : null,
      ticketsResolved: may.tickets ? entry.tickets : null,
      workloadScore: may.workload ? sumMoney(entry.scores) : null,
    };
  });
}

export const personnelColumns: ReportColumn[] = [
  { key: "employeeCode", title: "รหัสบุคลากร", type: "text", weight: 1.2 },
  { key: "name", title: "ชื่อ-สกุล", type: "text", weight: 2.5 },
  { key: "department", title: "หน่วยงานปัจจุบัน", type: "text", weight: 2 },
  { key: "tasksCompleted", title: "งานที่เสร็จ", type: "number" },
  { key: "ticketsResolved", title: "เรื่องบริการที่แก้", type: "number", weight: 1.2 },
  { key: "workloadScore", title: "ค่าภาระงานที่รับรอง", type: "number", weight: 1.4 },
];
