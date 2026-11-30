import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { getExecutiveDashboard } from "@/modules/dashboard/executive-service";
import { saveTarget } from "@/modules/kpi/target-service";
import { REPORT_KEYS, type ReportKey } from "@/modules/reporting/definitions";
import { exportReport } from "@/modules/reporting/export-service";
import { buildReport } from "@/modules/reporting/report-service";
import { parseReportFilters } from "@/modules/reporting/schemas";
import { dataRows, readPdf, readSheet } from "../helpers/export-files";
import { seedIdentityData } from "../helpers/seed";
import {
  as,
  bkk,
  createPhase7World,
  day,
  makeCustomUser,
  makeUser,
  NOW,
  resetDatabaseRows,
  seedTask,
  seedTicket,
  TODAY,
  type Phase7World,
} from "../helpers/phase7";

let world: Phase7World;
/** Fiscal year 2568: 1 October 2024 – 30 September 2025. */
let previousYear: string;

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createPhase7World();
  previousYear = (
    await prisma.fiscalYear.create({
      data: { year: 2568, startDate: day("2024-10-01"), endDate: day("2025-09-30") },
    })
  ).id;
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const build = async (
  key: ReportKey,
  filters: Record<string, string> = {},
  userId = world.admin,
) => {
  const [, context] = await as(userId);
  return buildReport(
    key,
    parseReportFilters({ fiscalYearId: world.fiscalYear, ...filters }),
    context,
    NOW,
  );
};

const column = (table: Awaited<ReturnType<typeof build>>, key: string) =>
  table.rows.map((row) => row[key]);

const summaryOf = (table: Awaited<ReturnType<typeof build>>) =>
  Object.fromEntries(table.summary.map((entry) => [entry.label, entry.value]));

describe("report filters", () => {
  it("requires a fiscal year", () => {
    expect(() => parseReportFilters({})).toThrow(expect.objectContaining({ httpStatus: 400 }));
  });

  it.each([
    { departmentId: "abc" },
    { fiscalYearId: "abc" },
    { periodId: "1" },
    { order: "sideways" },
  ])("rejects %o instead of silently ignoring it", (over) => {
    expect(() => parseReportFilters({ fiscalYearId: previousYear, ...over })).toThrow(
      expect.objectContaining({ code: "VALIDATION_ERROR" }),
    );
  });

  it("treats empty form fields as not selected", () => {
    expect(
      parseReportFilters({ fiscalYearId: previousYear, departmentId: "", status: "" }),
    ).toEqual({ fiscalYearId: previousYear, order: "asc" });
  });

  it("refuses an unknown status instead of returning everything", async () => {
    await expect(build("tasks", { status: "DONE" })).rejects.toMatchObject({
      code: "INVALID_FILTER",
    });
  });

  it("refuses a fiscal year or department that does not exist", async () => {
    const missing = "00000000-0000-7000-8000-000000000000";
    await expect(build("tasks", { fiscalYearId: missing })).rejects.toMatchObject({
      code: "INVALID_FILTER",
    });
    await expect(build("tasks", { departmentId: missing })).rejects.toMatchObject({
      code: "INVALID_FILTER",
    });
  });
});

describe("fiscal year filtering", () => {
  it("splits tasks at 30 September / 1 October by due date", async () => {
    const before = await seedTask(world, { due: "2025-09-30" });
    const first = await seedTask(world, { due: "2025-10-01" });
    const last = await seedTask(world, { due: "2026-09-30" });
    await seedTask(world, { due: "2026-10-01" });

    expect(column(await build("tasks"), "taskNo")).toEqual([first.taskNo, last.taskNo]);
    expect(column(await build("tasks", { fiscalYearId: previousYear }), "taskNo")).toEqual([
      before.taskNo,
    ]);
  });

  it("places a task without a due date by its Bangkok creation day", async () => {
    const early = await seedTask(world, { created: "2025-10-01T00:30:00" });
    const late = await seedTask(world, { created: "2025-09-30T23:30:00" });

    expect(column(await build("tasks"), "taskNo")).toEqual([early.taskNo]);
    expect(column(await build("tasks", { fiscalYearId: previousYear }), "taskNo")).toEqual([
      late.taskNo,
    ]);
  });

  it("splits tickets at midnight in Bangkok by the day they were reported", async () => {
    const inside = await seedTicket(world, { created: "2025-10-01T00:30:00" });
    const outside = await seedTicket(world, { created: "2025-09-30T23:30:00" });

    expect(column(await build("tickets"), "ticketNo")).toEqual([inside.ticketNo]);
    expect(column(await build("tickets", { fiscalYearId: previousYear }), "ticketNo")).toEqual([
      outside.ticketNo,
    ]);
  });

  it.each(REPORT_KEYS)("applies the year to the %s report and states it", async (key) => {
    const table = await build(key);

    expect(table.filters[0]).toMatchObject({
      label: "ปีงบประมาณ",
      value: expect.stringContaining("2569"),
    });
  });
});

describe("report contents", () => {
  it("marks each task's timeliness and totals match the rows", async () => {
    await seedTask(world, { due: "2026-01-10", completed: "2026-01-10T23:30:00" });
    await seedTask(world, { due: "2026-01-10", completed: "2026-01-11T00:30:00" });
    await seedTask(world, { due: "2026-02-01" });
    await seedTask(world, { due: "2026-06-01" });
    await seedTask(world, { due: "2026-02-01", status: "CANCELLED" });

    const table = await build("tasks");

    expect(column(table, "timeliness")).toEqual([
      "เสร็จตามกำหนด",
      "เสร็จล่าช้า",
      "เกินกำหนด",
      "—",
      "ยังไม่ถึงกำหนด",
    ]);
    expect(summaryOf(table)).toMatchObject({
      งานทั้งหมด: "5",
      เสร็จแล้ว: "2",
      เกินกำหนด: "1",
    });
  });

  it("filters by department including sub-units, and by status", async () => {
    const mine = await seedTask(world, { due: "2026-02-01" });
    await seedTask(world, { due: "2026-02-02", departmentId: world.departmentB });
    await seedTask(world, { due: "2026-02-03", status: "CANCELLED" });

    const table = await build("tasks", {
      departmentId: world.departmentA,
      status: "IN_PROGRESS",
    });

    expect(column(table, "taskNo")).toEqual([mine.taskNo]);
    expect(table.filters.map((entry) => entry.label)).toEqual(["ปีงบประมาณ", "หน่วยงาน", "สถานะ"]);
  });

  it("never shows a record the viewer cannot open in its module", async () => {
    await seedTask(world, { due: "2026-02-01" });
    const own = await seedTask(world, { due: "2026-02-02", departmentId: world.departmentB });

    const scoped = await build("tasks", {}, world.head.userId);
    expect(scoped.rows).toHaveLength(1);
    expect(column(scoped, "taskNo")).not.toContain(own.taskNo);
    // Asking for another unit does not widen the view.
    await expect(
      build("tasks", { departmentId: world.departmentB }, world.head.userId),
    ).resolves.toMatchObject({ rows: [] });
  });

  it("needs the report permission and the module permission", async () => {
    await expect(build("tasks", {}, world.staff.userId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const noBudget = await makeCustomUser(
      "REPORT_ONLY",
      ["reports.operational.view", "work.tasks.read"],
      "ALL",
      world.departmentA,
    );
    await expect(build("tasks", {}, noBudget.userId)).resolves.toBeDefined();
    await expect(build("budget", {}, noBudget.userId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(build("executive", {}, noBudget.userId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("sorts every row by the chosen column", async () => {
    await seedTask(world, { due: "2026-02-03" });
    await seedTask(world, { due: "2026-01-02" });
    await seedTask(world, { due: "2025-12-31" });

    const table = await build("tasks", { sort: "dueDate", order: "desc" });

    expect(table.rows.map((row) => row.dueDateKey)).toEqual([
      "2026-02-03",
      "2026-01-02",
      "2025-12-31",
    ]);
  });

  it("adds each person's completed tasks, resolved tickets and verified workload", async () => {
    await seedTask(world, {
      due: "2026-01-10",
      completed: "2026-01-09T10:00:00",
      assignee: world.staff.personnelId,
    });
    await seedTicket(world, { resolved: "2026-01-10T12:00:00" });
    await prisma.ticket.updateMany({
      data: { resolvedById: world.staff.userId },
    });
    const record = (status: "VERIFIED" | "SUBMITTED", title: string) =>
      prisma.workloadRecord.create({
        data: {
          periodId: world.period,
          personnelId: world.staff.personnelId,
          itemId: world.teaching,
          departmentId: world.departmentA,
          activityDate: day("2026-02-01"),
          title,
          quantity: "2.00",
          categoryName: "ด้าน",
          groupName: "กลุ่ม",
          itemName: "รายการ",
          unitName: "ชั่วโมง",
          scorePerUnit: "2.50",
          totalScore: "5.00",
          status,
          submissionRound: 1,
          submittedAt: NOW,
          verifiedAt: status === "VERIFIED" ? NOW : null,
        },
      });
    await record("VERIFIED", "รับรองแล้ว");
    await record("SUBMITTED", "รอตรวจ");

    const table = await build("personnel");

    expect(table.rows).toEqual([
      expect.objectContaining({
        tasksCompleted: 1,
        ticketsResolved: 1,
        workloadScore: "5.00",
      }),
    ]);
  });

  it("totals approved budgets of the year only", async () => {
    const plan = async (code: string, status: "ACTIVE" | "DRAFT", fiscalYearId: string) => {
      const row = await prisma.budgetPlan.create({
        data: {
          code,
          name: code,
          fiscalYearId,
          departmentId: world.departmentA,
          fundingSource: "GOVERNMENT",
          totalAmount: "1000.00",
          status,
          createdById: world.admin,
        },
      });
      const item = await prisma.budgetItem.create({
        data: { planId: row.id, categoryId: world.operating, name: `รายการ ${code}` },
      });
      const entry = (type: "ALLOCATION" | "EXPENDITURE", amount: string) =>
        prisma.budgetTransaction.create({
          data: {
            itemId: item.id,
            type,
            amount,
            transactionDate: day("2026-01-05"),
            documentNo: type === "EXPENDITURE" ? `DOC-${code}` : null,
            description: type,
            createdById: world.admin,
          },
        });
      await entry("ALLOCATION", "600.10");
      if (status === "ACTIVE") await entry("EXPENDITURE", "100.05");
    };
    await plan("FY69_A", "ACTIVE", world.fiscalYear);
    await plan("FY69_B", "ACTIVE", world.fiscalYear);
    await plan("FY69_X", "DRAFT", world.fiscalYear);

    const table = await build("budget");

    expect(column(table, "planCode")).toEqual(["FY69_A", "FY69_B"]);
    expect(summaryOf(table)).toMatchObject({
      จัดสรรรวม: "1200.20",
      เบิกจ่ายรวม: "200.10",
      คงเหลือรวม: "1000.10",
    });
  });
});

describe("executive dashboard", () => {
  async function activity() {
    await seedTask(world, { due: "2026-01-10", completed: "2026-01-09T10:00:00" });
    await seedTask(world, { due: "2026-02-01" });
    await seedTask(world, { due: "2026-02-02", departmentId: world.departmentB });
    await seedTask(world, { due: "2026-06-01", status: "CANCELLED" });
    await seedTask(world, { due: "2025-09-01" });
    await seedTicket(world, { due: "2026-01-10T12:00:00", resolved: "2026-01-10T11:00:00" });
    await seedTicket(world, { due: "2026-01-11T12:00:00" });
    await seedTicket(world, { resolved: "2026-01-12T11:00:00", rating: 4 });
    await seedTicket(world, { created: "2025-08-01T09:00:00" });
    await prisma.infrastructureIncident.create({
      data: {
        incidentNo: "INC-2569-000001",
        systemId: world.system,
        title: "สวิตช์ล่ม",
        description: "ล่ม",
        severity: "HIGH",
        occurredAt: bkk("2026-01-15T08:00:00"),
        reportedById: world.admin,
      },
    });
  }

  const dashboard = async (userId = world.admin, filters: Record<string, string> = {}) => {
    const [, context] = await as(userId);
    return getExecutiveDashboard(
      parseReportFilters({ fiscalYearId: world.fiscalYear, ...filters }),
      context,
      NOW,
    );
  };

  it("matches direct counts of the stored records", async () => {
    await activity();
    const yearTasks = { dueDate: { gte: day("2025-10-01"), lte: day("2026-09-30") } };
    const yearTickets = {
      createdAt: { gte: bkk("2025-10-01T00:00:00"), lt: bkk("2026-10-01T00:00:00") },
    };

    const data = await dashboard();

    expect(data.tasks).toMatchObject({
      total: await prisma.task.count({ where: yearTasks }),
      completed: await prisma.task.count({ where: { ...yearTasks, status: "COMPLETED" } }),
      cancelled: await prisma.task.count({ where: { ...yearTasks, status: "CANCELLED" } }),
      overdue: await prisma.task.count({
        where: { dueDate: { gte: day("2025-10-01"), lt: TODAY }, status: "IN_PROGRESS" },
      }),
    });
    expect(data.tasks!.byStatus.IN_PROGRESS).toBe(
      await prisma.task.count({ where: { ...yearTasks, status: "IN_PROGRESS" } }),
    );
    expect(data.tickets).toMatchObject({
      total: await prisma.ticket.count({ where: yearTickets }),
      resolved: await prisma.ticket.count({
        where: { ...yearTickets, resolvedAt: { not: null } },
      }),
      slaBreached: 1,
      satisfaction: "4.00",
    });
    expect(data.incidents).toEqual({ total: 1, open: 1 });
    expect(data.assets!.total).toBe(await prisma.asset.count());
    expect(data.assets!.byStatus.IN_USE).toBe(1);
    expect(data.overdueTasks.length).toBe(data.tasks!.overdue);
  });

  it("shows the same numbers as the operational reports and the KPI list", async () => {
    await activity();
    await saveTarget(
      {
        definitionId: world.onTimeKpi,
        periodId: world.kpiPeriod,
        targetValue: "80",
      },
      ...(await as(world.admin)),
    );

    const data = await dashboard();
    const tasks = summaryOf(await build("tasks"));
    const tickets = summaryOf(await build("tickets"));
    const kpi = await build("kpi");

    expect(String(data.tasks!.total)).toBe(tasks["งานทั้งหมด"]);
    expect(String(data.tasks!.overdue)).toBe(tasks["เกินกำหนด"]);
    expect(String(data.tickets!.total)).toBe(tickets["เรื่องทั้งหมด"]);
    expect(data.kpi!.summary.total).toBe(kpi.rows.length);
    expect(data.kpi!.rows[0]!.value).toBe(kpi.rows[0]!.actualValue);
  });

  it("exports exactly the figures shown on screen", async () => {
    await activity();
    const data = await dashboard();

    const table = await build("executive");
    const value = (section: string, metric: string) =>
      table.rows.find((row) => row.section === section && row.metric === metric)?.value;

    expect(value("งานและภารกิจ", "งานทั้งหมด")).toBe(String(data.tasks!.total));
    expect(value("บริการไอที", "เกิน SLA")).toBe(String(data.tickets!.slaBreached));
    expect(value("เหตุขัดข้อง", "เหตุในปีงบประมาณ")).toBe("1");
  });

  it("breaks maintenance into parts that add up to the total", async () => {
    await prisma.maintenanceSchedule.create({
      data: {
        scheduleNo: "PM-2569-000001",
        title: "ตรวจรายเดือน",
        assetId: world.asset,
        intervalValue: 1,
        intervalUnit: "MONTH",
        firstDueDate: day("2026-02-10"),
        createdById: world.admin,
      },
    });

    const rows = (await build("executive")).rows.filter(
      (row) => row.section === "บำรุงรักษาเชิงป้องกัน",
    );
    const [total, ...parts] = rows.map((row) => Number(row.value));

    expect(total).toBe(8);
    expect(parts.reduce((sum, value) => sum + value, 0)).toBe(total);
  });

  it("narrows to one department and its sub-units", async () => {
    await activity();

    const data = await dashboard(world.admin, { departmentId: world.departmentB });

    expect(data.tasks!.total).toBe(1);
    expect(data.tickets!.total).toBe(0);
    expect(data.incidents!.total).toBe(1);
  });

  it("confines a department scope to its own units", async () => {
    await activity();

    const data = await dashboard(world.head.userId);
    expect(data.tasks!.total).toBe(3);
    expect(data.incidents!.total).toBe(0);
    await expect(
      dashboard(world.head.userId, { departmentId: world.departmentB }),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
  });

  it("keeps a department dashboard inside its units even with wider module access", async () => {
    await activity();
    // Roles are created through the helper; the user under test holds both.
    await makeCustomUser(
      "EXEC_DEPT_ONLY",
      ["reports.executive.view"],
      "DEPARTMENT",
      world.departmentA,
    );
    await makeCustomUser("TASKS_EVERYWHERE", ["work.tasks.read"], "ALL", world.departmentA);
    const mixed = await makeUser(
      [
        ["EXEC_DEPT_ONLY", "DEPARTMENT"],
        ["TASKS_EVERYWHERE", "ALL"],
      ],
      { departmentId: world.departmentA },
    );

    const data = await dashboard(mixed.userId);

    // The task of department B is readable in its module but is not part of this dashboard.
    expect(data.tasks!.total).toBe(3);
  });

  it("leaves out sections the viewer has no module permission for", async () => {
    const narrow = await makeCustomUser(
      "EXEC_TASKS_ONLY",
      ["reports.executive.view", "work.tasks.read"],
      "ALL",
      world.departmentA,
    );

    const data = await dashboard(narrow.userId);

    expect(data.tasks).not.toBeNull();
    for (const section of [data.tickets, data.budget, data.kpi, data.assets, data.workload]) {
      expect(section).toBeNull();
    }
  });

  it("is refused to team or personal scope", async () => {
    const team = await makeCustomUser(
      "EXEC_SELF",
      ["reports.executive.view"],
      "ALL",
      world.departmentA,
    );
    await prisma.userRole.updateMany({ where: { userId: team.userId }, data: { scope: "SELF" } });

    await expect(dashboard(team.userId)).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
    await expect(dashboard(world.staff.userId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("exports", () => {
  const exportAs = async (
    key: ReportKey,
    format: "xlsx" | "pdf",
    filters: Record<string, string> = {},
    userId = world.admin,
  ) =>
    exportReport(
      key,
      format,
      parseReportFilters({ fiscalYearId: world.fiscalYear, ...filters }),
      ...(await as(userId)),
      NOW,
    );

  async function mixed() {
    const kept = [
      await seedTask(world, { due: "2026-02-03" }),
      await seedTask(world, { due: "2026-01-02" }),
    ];
    const excluded = [
      await seedTask(world, { due: "2026-02-04", departmentId: world.departmentB }),
      await seedTask(world, { due: "2026-02-05", status: "CANCELLED" }),
      await seedTask(world, { due: "2025-09-30" }),
    ];
    return {
      kept,
      excluded,
      filters: {
        departmentId: world.departmentA,
        status: "IN_PROGRESS",
        sort: "dueDate",
        order: "desc",
      },
    };
  }

  it("writes the same rows, in the same order, as the screen to Excel", async () => {
    const { kept, filters } = await mixed();
    const screen = await build("tasks", filters);

    const file = await exportAs("tasks", "xlsx", filters);
    const sheet = await readSheet(file.bytes);

    expect(file).toMatchObject({
      filename: "sru-ccms-tasks-2569.xlsx",
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const rows = dataRows(sheet, screen.columns[0]!.title);
    expect(rows.map((row) => row[0])).toEqual(kept.map((task) => task.taskNo));
    expect(rows).toEqual(
      screen.rows.map((row) =>
        screen.columns.map((col) =>
          row[col.key] === null
            ? ""
            : String(col.type === "number" ? Number(row[col.key]) : row[col.key]),
        ),
      ),
    );
    for (const entry of [...screen.filters, ...screen.summary]) {
      expect(sheet.some((row) => row[0] === entry.label && row[1] === entry.value)).toBe(true);
    }
  });

  it("keeps text that looks like a formula as text", async () => {
    const task = await seedTask(world, { due: "2026-02-03" });
    await prisma.task.update({ where: { id: task.id }, data: { title: '=HYPERLINK("x")' } });

    const sheet = await readSheet((await exportAs("tasks", "xlsx")).bytes);

    expect(sheet.flat()).toContain('=HYPERLINK("x")');
  });

  it("writes only the filtered records to PDF", async () => {
    const { kept, excluded, filters } = await mixed();

    const file = await exportAs("tasks", "pdf", filters);
    const text = (await readPdf(file.bytes)).join(" ");

    expect(file).toMatchObject({
      filename: "sru-ccms-tasks-2569.pdf",
      contentType: "application/pdf",
    });
    expect(file.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    for (const task of kept) expect(text).toContain(task.taskNo);
    for (const task of excluded) expect(text).not.toContain(task.taskNo);
    expect(text).toContain("2569");
    expect(text.indexOf(kept[0]!.taskNo)).toBeLessThan(text.indexOf(kept[1]!.taskNo));
  });

  it("continues a long PDF over pages without losing or repeating rows", async () => {
    const tasks = [];
    for (let index = 0; index < 80; index += 1) {
      tasks.push(await seedTask(world, { due: "2026-02-03" }));
    }

    const pages = await readPdf((await exportAs("tasks", "pdf")).bytes);
    const text = pages.join(" ");

    expect(pages.length).toBeGreaterThan(1);
    for (const task of tasks) {
      expect(text.split(task.taskNo)).toHaveLength(2);
    }
    pages.forEach((page, index) => expect(page).toContain(`${index + 1} / ${pages.length}`));
  });

  it.each(REPORT_KEYS)("produces both formats of the %s report", async (key) => {
    await seedTask(world, { due: "2026-02-03" });

    for (const format of ["xlsx", "pdf"] as const) {
      const file = await exportAs(key, format);
      expect(file.bytes.length).toBeGreaterThan(500);
    }
  });

  it("records who exported what with which filters", async () => {
    const { filters } = await mixed();

    await exportAs("tasks", "xlsx", filters);

    await expect(
      prisma.auditLog.findFirstOrThrow({ where: { action: "report.exported" } }),
    ).resolves.toMatchObject({
      actorUserId: world.admin,
      entityType: "report",
      changes: expect.objectContaining({
        report: "tasks",
        format: "xlsx",
        rowCount: 2,
        filters: expect.objectContaining({ departmentId: world.departmentA }),
      }),
    });
  });

  it("needs the export permission on top of the report", async () => {
    const viewer = await makeCustomUser(
      "VIEW_NO_EXPORT",
      ["reports.operational.view", "work.tasks.read"],
      "ALL",
      world.departmentA,
    );

    await expect(build("tasks", {}, viewer.userId)).resolves.toBeDefined();
    await expect(exportAs("tasks", "xlsx", {}, viewer.userId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(prisma.auditLog.count({ where: { action: "report.exported" } })).resolves.toBe(0);
  });
});

describe("visibility of every operational report", () => {
  /** One record of each kind in department B, which department A's head cannot open. */
  async function elsewhere() {
    await seedTicket(world, { departmentId: world.departmentB });
    await prisma.maintenanceSchedule.create({
      data: {
        scheduleNo: "PM-2569-000009",
        title: "สวิตช์ของงาน ข",
        systemId: world.system,
        intervalValue: 1,
        intervalUnit: "YEAR",
        firstDueDate: day("2026-02-10"),
        createdById: world.admin,
      },
    });
    const plan = await prisma.budgetPlan.create({
      data: {
        code: "FY69_UNIT_B",
        name: "งบของงาน ข",
        fiscalYearId: world.fiscalYear,
        departmentId: world.departmentB,
        fundingSource: "GOVERNMENT",
        totalAmount: "500.00",
        status: "ACTIVE",
        createdById: world.admin,
      },
    });
    await prisma.budgetItem.create({
      data: { planId: plan.id, categoryId: world.operating, name: "รายการ" },
    });
    await prisma.workloadRecord.create({
      data: {
        periodId: world.period,
        personnelId: world.outsider.personnelId,
        itemId: world.teaching,
        departmentId: world.departmentB,
        activityDate: day("2026-02-01"),
        title: "อบรม",
        quantity: "2.00",
        categoryName: "ด้าน",
        groupName: "กลุ่ม",
        itemName: "รายการ",
        unitName: "ชั่วโมง",
        scorePerUnit: "2.50",
        totalScore: "5.00",
        status: "VERIFIED",
        submissionRound: 1,
        submittedAt: NOW,
        verifiedAt: NOW,
      },
    });
  }

  it.each(["tickets", "maintenance", "budget", "personnel"] as const)(
    "keeps another unit's records out of the %s report",
    async (key) => {
      await elsewhere();

      // The administrator sees the record, so its absence below means something.
      expect((await build(key)).rows).toHaveLength(1);
      expect((await build(key, {}, world.head.userId)).rows).toHaveLength(0);
    },
  );

  it("refuses to export more rows than the limit instead of cutting them off", async () => {
    await prisma.task.createMany({
      data: Array.from({ length: 5_001 }, (_, index) => ({
        taskNo: `BULK-${String(index).padStart(5, "0")}`,
        title: "งานจำนวนมาก",
        departmentId: world.departmentA,
        approvalWorkflowId: world.workflowId,
        status: "IN_PROGRESS" as const,
        dueDate: day("2026-02-01"),
        createdById: world.admin,
      })),
    });
    const [actor, context] = await as(world.admin);

    await expect(
      exportReport(
        "tasks",
        "xlsx",
        parseReportFilters({ fiscalYearId: world.fiscalYear }),
        actor,
        context,
        NOW,
      ),
    ).rejects.toMatchObject({ code: "TOO_MANY_ROWS" });
    await expect(prisma.auditLog.count({ where: { action: "report.exported" } })).resolves.toBe(0);
  });
});
