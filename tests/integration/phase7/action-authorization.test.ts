/**
 * Server Actions are public HTTP endpoints. Only the Next.js request context
 * and the Auth.js cookie lookup are replaced; everything else is real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { getFiscalYear } from "@/lib/datetime/fiscal-year";
import { prisma } from "@/lib/db/prisma";
import * as calendarActions from "@/modules/calendar/actions/calendar-actions";
import * as maintenanceActions from "@/modules/calendar/actions/maintenance-actions";
import type { ActionState } from "@/modules/identity/action-state";
import * as kpiActions from "@/modules/kpi/actions/kpi-actions";
import { fiscalYearRange } from "@/modules/system/fiscal-year";
import { seedIdentityData } from "../helpers/seed";
import { createPhase7World, resetDatabaseRows, type Phase7World } from "../helpers/phase7";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));
const navigation = vi.hoisted(() => ({ redirected: "" }));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    navigation.redirected = url;
    throw new Error("NEXT_REDIRECT");
  },
}));

type Action = (previous: ActionState, formData: FormData) => Promise<ActionState>;

const mutations = Object.entries({
  ...calendarActions,
  ...maintenanceActions,
  ...kpiActions,
}) as Array<[string, Action]>;

const run = (action: Action, fields: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.append(key, value);
  return action({ status: "idle" }, formData);
};

const ok = async (action: Action, fields: Record<string, string>) => {
  const state = await run(action, fields);
  expect(state).toMatchObject({ status: "success" });
};

/** For actions that finish with `redirect`; returns the new record id. */
const created = async (action: Action, fields: Record<string, string>) => {
  navigation.redirected = "";
  const outcome = await run(action, fields).catch((error: Error) => error.message);
  expect(outcome).toBe("NEXT_REDIRECT");
  return /\/([0-9a-f-]{36})/.exec(navigation.redirected)![1]!;
};

const signIn = (userId: string) => {
  session.current = { user: { id: userId, sessionVersion: 0 } };
};

// Actions use the real date, so the fiscal year must contain today.
const today = todayInBangkok().toISOString().slice(0, 10);
const later = new Date(todayInBangkok().getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
const yearBe = getFiscalYear().beYear;

describe("Phase 7 Server Actions (PostgreSQL)", () => {
  let world: Phase7World;

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    session.current = null;
    world = await createPhase7World({
      fiscalYear: { year: yearBe, ...fiscalYearRange(yearBe) },
    });
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("covers every mutation of Phase 7", () => {
    expect(mutations.length).toBe(18);
  });

  it.each(mutations)("%s rejects an anonymous caller", async (_name, action) => {
    await expect(run(action)).resolves.toEqual({ status: "error", message: "กรุณาเข้าสู่ระบบ" });
  });

  it.each(mutations)("%s rejects a read-only role", async (_name, action) => {
    signIn(world.auditor.userId);

    await expect(run(action)).resolves.toEqual({
      status: "error",
      message: "คุณไม่มีสิทธิ์ดำเนินการนี้",
    });
  });

  it("creates, edits and cancels an event from form fields", async () => {
    signIn(world.admin);
    const fields = {
      title: "อบรมการใช้ระบบ",
      category: "TRAINING",
      visibility: "DEPARTMENT",
      departmentId: world.departmentA,
      startsAt: `${later}T09:00`,
      endsAt: `${later}T12:00`,
    };
    const eventId = await created(calendarActions.createEventAction, fields);

    await ok(calendarActions.updateEventAction, { ...fields, eventId, allDay: "on" });
    const row = await prisma.calendarEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row).toMatchObject({ allDay: true, departmentId: world.departmentA });
    // Bangkok midnight is 17:00 UTC the previous day.
    expect(row.startsAt.toISOString()).toContain("T17:00:00.000Z");

    await ok(calendarActions.cancelEventAction, { eventId, reason: "เลื่อน" });
  });

  it("rosters and cancels a duty", async () => {
    signIn(world.head.userId);
    await ok(calendarActions.createDutyAction, {
      personnelId: world.staff.personnelId,
      type: "ON_CALL",
      startsAt: `${later}T16:00`,
      endsAt: `${later}T20:00`,
      location: "ห้องเวร",
    });
    const duty = await prisma.dutySchedule.findFirstOrThrow();
    expect(duty.startsAt.toISOString()).toBe(`${later}T09:00:00.000Z`);

    await ok(calendarActions.cancelDutyAction, { dutyId: duty.id, reason: "สลับเวร" });
  });

  it("reports a validation message instead of saving bad input", async () => {
    signIn(world.admin);

    const state = await run(calendarActions.createDutyAction, {
      personnelId: world.staff.personnelId,
      type: "ON_CALL",
      startsAt: "2026-02-30T16:00",
      endsAt: `${later}T20:00`,
    });

    expect(state).toEqual({ status: "error", message: "ไม่มีวันหรือเวลานี้" });
    await expect(prisma.dutySchedule.count()).resolves.toBe(0);
  });

  it("runs a maintenance schedule from creation to completion and skip", async () => {
    signIn(world.admin);
    const scheduleId = await created(maintenanceActions.createScheduleAction, {
      title: "ตรวจรายสัปดาห์",
      target: `asset:${world.asset}`,
      intervalValue: "1",
      intervalUnit: "WEEK",
      firstDueDate: today,
      assigneePersonnelId: world.staff.personnelId,
    });
    await ok(maintenanceActions.updateScheduleAction, {
      scheduleId,
      title: "ตรวจรายสัปดาห์ (ปรับ)",
      assigneePersonnelId: world.staff.personnelId,
    });

    signIn(world.staff.userId);
    await ok(maintenanceActions.recordOccurrenceAction, {
      scheduleId,
      dueDate: today,
      completedOn: today,
      result: "ปกติ",
      cost: "1,500.50",
    });
    await expect(prisma.assetMaintenance.findFirstOrThrow()).resolves.toMatchObject({
      result: "ปกติ",
    });

    signIn(world.admin);
    const nextWeek = new Date(todayInBangkok().getTime() + 7 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await ok(maintenanceActions.skipOccurrenceAction, {
      scheduleId,
      dueDate: nextWeek,
      reason: "เครื่องถูกยืม",
    });
    await expect(prisma.maintenanceScheduleRecord.count()).resolves.toBe(2);
  });

  it("configures a KPI, sets a target and moves its result through confirm and reopen", async () => {
    signIn(world.admin);
    await ok(kpiActions.saveKpiCategoryAction, {
      code: "quality",
      name: "คุณภาพ",
      sortOrder: "2",
      isActive: "on",
    });
    const category = await prisma.kpiCategory.findUniqueOrThrow({ where: { code: "QUALITY" } });
    await ok(kpiActions.saveKpiDefinitionAction, {
      code: "KPI_DOWNTIME",
      name: "เวลาหยุดบริการ",
      categoryId: category.id,
      unitName: "ชั่วโมง",
      direction: "LOWER_IS_BETTER",
      dataSource: "MANUAL",
      isActive: "on",
    });
    const range = fiscalYearRange(yearBe);
    await ok(kpiActions.saveKpiPeriodAction, {
      code: "KPI_ALL",
      name: "ทั้งปี",
      fiscalYearId: world.fiscalYear,
      startDate: range.startDate.toISOString().slice(0, 10),
      endDate: range.endDate.toISOString().slice(0, 10),
    });
    const period = await prisma.kpiPeriod.findUniqueOrThrow({ where: { code: "KPI_ALL" } });
    await ok(kpiActions.setKpiPeriodStatusAction, { periodId: period.id, status: "OPEN" });
    const definition = await prisma.kpiDefinition.findUniqueOrThrow({
      where: { code: "KPI_DOWNTIME" },
    });

    const targetId = await created(kpiActions.createTargetAction, {
      definitionId: definition.id,
      periodId: period.id,
      departmentId: "",
      targetValue: "4",
      warningValue: "6",
    });
    await ok(kpiActions.updateTargetAction, { targetId, targetValue: "5", warningValue: "8" });
    await ok(kpiActions.recordResultAction, { targetId, actualValue: "3.25" });
    await ok(kpiActions.confirmResultAction, { targetId });
    await ok(kpiActions.reopenResultAction, { targetId, reason: "แก้ตัวเลข" });

    await expect(
      prisma.kpiReport.findUniqueOrThrow({ where: { targetId } }),
    ).resolves.toMatchObject({ status: "DRAFT" });
  });
});
