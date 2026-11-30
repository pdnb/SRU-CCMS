import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  saveKpiCategory,
  saveKpiDefinition,
  saveKpiPeriod,
  setKpiPeriodStatus,
} from "@/modules/kpi/config-service";
import { computeKpi } from "@/modules/kpi/data-sources";
import { getKpiTarget, listKpiResults } from "@/modules/kpi/query-service";
import { confirmResult, recordResult, reopenResult } from "@/modules/kpi/result-service";
import { saveTarget } from "@/modules/kpi/target-service";
import { dateWindow } from "@/modules/reporting/period";
import { seedIdentityData } from "../helpers/seed";
import {
  as,
  bkk,
  createPhase7World,
  day,
  makeCustomUser,
  NOW,
  resetDatabaseRows,
  seedTask,
  seedTicket,
  TODAY,
  type Phase7World,
} from "../helpers/phase7";

let world: Phase7World;

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createPhase7World();
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const H1 = () => dateWindow(day("2025-10-01"), day("2026-03-31"));

const compute = (
  source: Parameters<typeof computeKpi>[0],
  departmentIds: string[] | null = null,
  today = TODAY,
) => computeKpi(source, { window: H1(), departmentIds, today });

describe("automatic data sources", () => {
  /** On time 2, late 1, overdue 1; today's, cancelled, draft and outside are ignored. */
  async function tasks() {
    // 23:30 in Bangkok on the due date is still on time.
    await seedTask(world, { due: "2026-01-10", completed: "2026-01-10T23:30:00" });
    // 00:30 the next day is late although it is the same day in UTC.
    await seedTask(world, { due: "2026-01-10", completed: "2026-01-11T00:30:00" });
    await seedTask(world, { due: "2026-02-01" });
    await seedTask(world, { due: "2026-03-15" });
    await seedTask(world, { due: "2026-03-20", completed: "2026-03-14T10:00:00" });
    await seedTask(world, { due: "2026-02-01", status: "CANCELLED" });
    await seedTask(world, { due: "2026-02-01", status: "DRAFT" });
    await seedTask(world, { due: "2026-04-01", completed: "2026-03-01T10:00:00" });
  }

  it("measures the task on-time rate by Bangkok calendar days", async () => {
    await tasks();

    await expect(compute("TASK_ON_TIME_RATE")).resolves.toEqual({
      value: "50.00",
      numerator: 2,
      denominator: 4,
    });
  });

  it("limits a department target to its units", async () => {
    await tasks();
    await seedTask(world, { due: "2026-02-01", departmentId: world.departmentB });

    await expect(compute("TASK_ON_TIME_RATE", [world.departmentA])).resolves.toMatchObject({
      denominator: 4,
    });
    await expect(compute("TASK_ON_TIME_RATE", [world.departmentB])).resolves.toMatchObject({
      value: "0.00",
      denominator: 1,
    });
  });

  it("counts completed tasks between the Bangkok midnights of the period", async () => {
    await seedTask(world, { completed: "2025-09-30T23:30:00" });
    await seedTask(world, { completed: "2025-10-01T00:30:00" });
    await seedTask(world, { completed: "2026-03-10T12:00:00" });

    await expect(compute("TASKS_COMPLETED")).resolves.toMatchObject({ value: "2.00" });
  });

  it("measures the SLA rate over deadlines that have passed or were met", async () => {
    await seedTicket(world, { due: "2026-01-10T12:00:00", resolved: "2026-01-10T12:00:00" });
    await seedTicket(world, { due: "2026-01-10T12:00:00", resolved: "2026-01-10T12:01:00" });
    await seedTicket(world, { due: "2026-02-01T12:00:00" });
    // Still within its deadline, cancelled, and without an SLA: ignored.
    await seedTicket(world, { due: "2026-03-30T12:00:00" });
    await seedTicket(world, { due: "2026-01-05T12:00:00", cancelled: true });
    await seedTicket(world, { resolved: "2026-01-10T12:00:00" });

    await expect(compute("TICKET_SLA_RATE")).resolves.toEqual({
      value: "33.33",
      numerator: 1,
      denominator: 3,
    });
    await expect(compute("TICKETS_RESOLVED")).resolves.toMatchObject({ value: "3.00" });
  });

  it("does not count a clock paused before the deadline as a missed SLA", async () => {
    const pause = async (waitingSince: string) => {
      const ticket = await seedTicket(world, { due: "2026-02-01T12:00:00" });
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { status: "WAITING", waitingSince: bkk(waitingSince) },
      });
    };
    await seedTicket(world, { due: "2026-01-10T12:00:00", resolved: "2026-01-10T11:00:00" });
    // Paused in time: not judged. Paused after the deadline: already missed.
    await pause("2026-02-01T11:00:00");
    await pause("2026-02-01T13:00:00");

    await expect(compute("TICKET_SLA_RATE")).resolves.toEqual({
      value: "50.00",
      numerator: 1,
      denominator: 2,
    });
  });

  it("averages the ratings of tickets closed in the period", async () => {
    await seedTicket(world, { resolved: "2026-01-10T12:00:00", rating: 5 });
    await seedTicket(world, { resolved: "2026-01-11T12:00:00", rating: 4 });
    await seedTicket(world, { resolved: "2026-01-12T12:00:00", rating: 4 });
    await seedTicket(world, { resolved: "2025-09-01T12:00:00", rating: 1 });

    await expect(compute("TICKET_SATISFACTION")).resolves.toEqual({
      value: "4.33",
      numerator: 13,
      denominator: 3,
    });
  });

  it("counts skipped and overdue maintenance as not done", async () => {
    const schedule = await prisma.maintenanceSchedule.create({
      data: {
        scheduleNo: "PM-2569-000001",
        title: "ตรวจรายเดือน",
        assetId: world.asset,
        intervalValue: 1,
        intervalUnit: "MONTH",
        firstDueDate: day("2025-12-10"),
        createdById: world.admin,
      },
    });
    const work = await prisma.assetMaintenance.create({
      data: {
        assetId: world.asset,
        type: "PREVENTIVE",
        status: "COMPLETED",
        title: "ตรวจ",
        startedOn: day("2025-12-09"),
        completedOn: day("2025-12-09"),
        result: "ปกติ",
        createdById: world.admin,
        closedById: world.admin,
        closedAt: NOW,
      },
    });
    await prisma.maintenanceScheduleRecord.create({
      data: {
        scheduleId: schedule.id,
        dueDate: day("2025-12-10"),
        status: "COMPLETED",
        completedOn: day("2025-12-09"),
        result: "ปกติ",
        assetMaintenanceId: work.id,
        recordedById: world.admin,
      },
    });
    await prisma.maintenanceScheduleRecord.create({
      data: {
        scheduleId: schedule.id,
        dueDate: day("2026-01-10"),
        status: "SKIPPED",
        result: "ข้าม",
        recordedById: world.admin,
      },
    });
    // 10 Feb and 10 Mar are overdue; 10 Apr is outside the period.

    await expect(compute("PM_COMPLETION_RATE")).resolves.toEqual({
      value: "25.00",
      numerator: 1,
      denominator: 4,
    });
    await expect(compute("PM_COMPLETION_RATE", [world.departmentB])).resolves.toMatchObject({
      value: null,
      denominator: 0,
    });
  });

  it("has no figure before the period starts, even for counts", async () => {
    await expect(compute("TASKS_COMPLETED", null, day("2025-09-30"))).resolves.toEqual({
      value: null,
      numerator: null,
      denominator: null,
    });
  });
});

const target = (over: Record<string, unknown> = {}) => ({
  definitionId: world.manualKpi,
  periodId: world.kpiPeriod,
  targetValue: "95",
  warningValue: "90",
  ...over,
});

const setTarget = async (over: Record<string, unknown> = {}, userId = world.admin, id?: string) =>
  saveTarget(target(over), ...(await as(userId)), id);

const results = async (userId = world.admin, filter: Record<string, string> = {}) => {
  const [, context] = await as(userId);
  return listKpiResults({ fiscalYearId: world.fiscalYear, ...filter }, context, TODAY);
};

describe("KPI configuration", () => {
  const definition = (over: Record<string, unknown> = {}) => ({
    code: "KPI_NEW",
    name: "ตัวชี้วัดใหม่",
    categoryId: world.kpiCategory,
    unitName: "เรื่อง",
    direction: "HIGHER_IS_BETTER" as const,
    dataSource: "TICKETS_RESOLVED" as const,
    isActive: true,
    ...over,
  });

  it("is reserved for organisation-wide administrators", async () => {
    await expect(
      saveKpiDefinition(definition(), ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const scoped = await makeCustomUser(
      "KPI_UNIT_ADMIN",
      ["kpi.config.manage"],
      "DEPARTMENT",
      world.departmentA,
    );
    await expect(
      saveKpiCategory(
        { code: "NEW_CAT", name: "หมวด", sortOrder: 1, isActive: true },
        ...(await as(scoped.userId)),
      ),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
  });

  it("reports duplicate codes", async () => {
    await saveKpiDefinition(definition(), ...(await as(world.admin)));

    await expect(saveKpiDefinition(definition(), ...(await as(world.admin)))).rejects.toMatchObject(
      { code: "DUPLICATE_CODE" },
    );
  });

  it("keeps the meaning of a KPI that has targets", async () => {
    await setTarget();

    await expect(
      saveKpiDefinition(
        definition({ code: "KPI_UPTIME", direction: "LOWER_IS_BETTER", dataSource: "MANUAL" }),
        ...(await as(world.admin)),
        world.manualKpi,
      ),
    ).rejects.toMatchObject({ code: "DEFINITION_IN_USE" });
  });

  it("keeps periods inside their fiscal year and follows the status flow", async () => {
    const input = {
      code: "KPI69_Q1",
      name: "ไตรมาส 1",
      fiscalYearId: world.fiscalYear,
      startDate: day("2025-09-30"),
      endDate: day("2025-12-31"),
    };
    await expect(saveKpiPeriod(input, ...(await as(world.admin)))).rejects.toMatchObject({
      code: "PERIOD_OUTSIDE_YEAR",
    });
    const id = await saveKpiPeriod(
      { ...input, startDate: day("2025-10-01") },
      ...(await as(world.admin)),
    );
    const move = async (status: "DRAFT" | "OPEN" | "CLOSED") =>
      setKpiPeriodStatus(id, status, ...(await as(world.admin)));

    await expect(move("CLOSED")).rejects.toMatchObject({ code: "INVALID_STATUS_CHANGE" });
    await move("OPEN");
    await move("CLOSED");
    await expect(move("DRAFT")).rejects.toMatchObject({ code: "INVALID_STATUS_CHANGE" });
  });

  it("does not move a period under a confirmed result", async () => {
    const id = await setTarget();
    await recordResult(id, { actualValue: "96" }, ...(await as(world.admin)), NOW);
    await confirmResult(id, ...(await as(world.admin)), NOW);

    await expect(
      saveKpiPeriod(
        {
          code: "KPI69_H1",
          name: "ครึ่งปีแรก 2569",
          fiscalYearId: world.fiscalYear,
          startDate: day("2025-11-01"),
          endDate: day("2026-03-31"),
        },
        ...(await as(world.admin)),
        world.kpiPeriod,
      ),
    ).rejects.toMatchObject({ code: "PERIOD_HAS_RESULTS" });
  });

  it("refuses changes in a closed fiscal year", async () => {
    await prisma.fiscalYear.update({
      where: { id: world.fiscalYear },
      data: { isCurrent: false, isClosed: true },
    });

    await expect(setTarget()).rejects.toMatchObject({ code: "FISCAL_YEAR_CLOSED" });
  });
});

describe("KPI targets", () => {
  it("needs organisation-wide scope for an organisation target", async () => {
    await expect(setTarget({}, world.head.userId)).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await expect(
      setTarget({ departmentId: world.departmentA }, world.head.userId),
    ).resolves.toBeTypeOf("string");
    await expect(
      setTarget({ departmentId: world.departmentB }, world.head.userId),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
  });

  it("rejects a duplicate, even when requests race", async () => {
    const outcomes = await Promise.allSettled([setTarget(), setTarget(), setTarget()]);

    expect(outcomes.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    for (const row of outcomes) {
      if (row.status === "rejected") {
        expect(row.reason).toMatchObject({ code: "DUPLICATE_TARGET" });
      }
    }
  });

  it("puts the warning value on the worse side of the target", async () => {
    await expect(setTarget({ warningValue: "99" })).rejects.toMatchObject({
      code: "INVALID_WARNING",
    });
  });

  it("does not add targets to a closed period", async () => {
    await prisma.kpiPeriod.update({
      where: { id: world.kpiPeriod },
      data: { status: "CLOSED" },
    });

    await expect(setTarget()).rejects.toMatchObject({ code: "PERIOD_CLOSED" });
  });

  it("lets a unit reader see organisation targets and their own units only", async () => {
    await setTarget();
    await setTarget({ departmentId: world.departmentA });
    await setTarget({ departmentId: world.departmentB });

    const seen = await results(world.head.userId);

    expect(seen.map((row) => row.departmentId).sort()).toEqual([world.departmentA, null].sort());
    expect(await results()).toHaveLength(3);
    await expect(results(world.staff.userId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("hides another unit's target as if it did not exist", async () => {
    const id = await setTarget({ departmentId: world.departmentB });
    const [, context] = await as(world.head.userId);

    await expect(getKpiTarget(id, context, TODAY)).rejects.toMatchObject({ httpStatus: 404 });
  });
});

describe("KPI results", () => {
  const onTime = () =>
    setTarget({ definitionId: world.onTimeKpi, targetValue: "80", warningValue: undefined });
  const detail = async (id: string) => getKpiTarget(id, (await as(world.admin))[1], TODAY);
  const confirm = async (id: string, userId = world.admin) =>
    confirmResult(id, ...(await as(userId)), NOW);

  it("records and confirms a manual result", async () => {
    const id = await setTarget();
    await expect(detail(id)).resolves.toMatchObject({ value: null, status: "NO_DATA" });
    await expect(confirm(id)).rejects.toMatchObject({ code: "NO_DATA" });

    await recordResult(id, { actualValue: "92.5" }, ...(await as(world.admin)), NOW);
    await expect(detail(id)).resolves.toMatchObject({
      value: "92.50",
      status: "NEAR",
      basis: "DRAFT",
    });

    await confirm(id);
    await expect(detail(id)).resolves.toMatchObject({ basis: "CONFIRMED", value: "92.50" });
    await expect(
      recordResult(id, { actualValue: "99" }, ...(await as(world.admin)), NOW),
    ).rejects.toMatchObject({ code: "RESULT_CONFIRMED" });
    await expect(setTarget({ targetValue: "90" }, world.admin, id)).rejects.toMatchObject({
      code: "RESULT_CONFIRMED",
    });
  });

  it("does not accept a typed value for an automatic KPI", async () => {
    const id = await onTime();

    await expect(
      recordResult(id, { actualValue: "100" }, ...(await as(world.admin)), NOW),
    ).rejects.toMatchObject({ code: "AUTOMATIC_KPI" });
  });

  it("follows the data until confirmed, then stays frozen until reopened", async () => {
    const id = await onTime();
    await seedTask(world, { due: "2026-01-10", completed: "2026-01-09T10:00:00" });
    await expect(detail(id)).resolves.toMatchObject({
      value: "100.00",
      basis: "LIVE",
      status: "ACHIEVED",
    });

    await confirm(id);
    await seedTask(world, { due: "2026-01-10" });
    await expect(detail(id)).resolves.toMatchObject({ value: "100.00", basis: "CONFIRMED" });

    await expect(reopenResult(id, " ", ...(await as(world.admin)))).rejects.toMatchObject({
      code: "REASON_REQUIRED",
    });
    await reopenResult(id, "ข้อมูลเพิ่มเติม", ...(await as(world.admin)));
    await expect(detail(id)).resolves.toMatchObject({
      value: "50.00",
      numerator: 1,
      denominator: 2,
      basis: "LIVE",
      status: "MISSED",
    });
    await expect(
      prisma.auditLog.count({ where: { action: "kpi.result.reopened", entityId: id } }),
    ).resolves.toBe(1);
  });

  it("gives the same figure in the list and on the detail page", async () => {
    const id = await onTime();
    await seedTask(world, { due: "2026-01-10", completed: "2026-01-09T10:00:00" });
    await seedTask(world, { due: "2026-01-11" });
    await seedTask(world, { due: "2026-01-12" });

    const [row] = await results();
    const single = await detail(id);

    expect(row).toMatchObject({ value: "33.33", numerator: 1, denominator: 3 });
    expect(single).toMatchObject({
      value: row!.value,
      status: row!.status,
      achievementPercent: row!.achievementPercent,
    });
  });

  it("gives every viewer the same value, whatever records they can open", async () => {
    await onTime();
    await seedTask(world, { due: "2026-01-10", departmentId: world.departmentB });

    const [mine] = await results(world.head.userId);
    const [everyone] = await results();

    expect(mine).toMatchObject({ value: everyone!.value, denominator: 1 });
  });

  it("confirms only once when requests race", async () => {
    const id = await onTime();
    await seedTask(world, { due: "2026-01-10" });
    const [actor, context] = await as(world.admin);

    const outcomes = await Promise.allSettled(
      [0, 1, 2].map(() => confirmResult(id, actor, context, NOW)),
    );

    expect(outcomes.filter((row) => row.status === "fulfilled")).toHaveLength(1);
  });

  it("waits for the period to start", async () => {
    const id = await setTarget();

    await expect(
      recordResult(
        id,
        { actualValue: "1" },
        ...(await as(world.admin)),
        new Date("2025-09-30T05:00:00.000Z"),
      ),
    ).rejects.toMatchObject({ code: "PERIOD_NOT_STARTED" });
  });

  it("needs authority over the target and the matching permission", async () => {
    const id = await setTarget();

    await expect(
      recordResult(id, { actualValue: "1" }, ...(await as(world.head.userId)), NOW),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
    await expect(confirm(id, world.auditor.userId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("leaves draft periods out of results unless asked for", async () => {
    await setTarget();
    await prisma.kpiPeriod.update({ where: { id: world.kpiPeriod }, data: { status: "DRAFT" } });

    expect(await results()).toHaveLength(0);
    const [, context] = await as(world.admin);
    await expect(
      listKpiResults({ fiscalYearId: world.fiscalYear, includeDraft: true }, context, TODAY),
    ).resolves.toHaveLength(1);
  });
});
