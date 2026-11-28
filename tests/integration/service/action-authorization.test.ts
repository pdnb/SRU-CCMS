/**
 * Server Actions are public HTTP endpoints. Only the Next.js request context
 * and the Auth.js cookie lookup are replaced; everything else is real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { ActionState } from "@/modules/identity/action-state";
import * as assetActions from "@/modules/asset-management/actions/asset-actions";
import * as ticketActions from "@/modules/helpdesk/actions/ticket-actions";
import * as configActions from "@/modules/helpdesk/actions/config-actions";
import * as infraActions from "@/modules/infrastructure/actions/infra-actions";
import * as labActions from "@/modules/laboratory/actions/lab-actions";
import { seedIdentityData } from "../helpers/seed";
import { createServiceWorld, resetDatabaseRows, type ServiceWorld } from "../helpers/service";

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
  ...ticketActions,
  ...configActions,
  ...assetActions,
  ...labActions,
  ...infraActions,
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

describe("Phase 5 Server Actions (PostgreSQL)", () => {
  let world: ServiceWorld;

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    session.current = null;
    world = await createServiceWorld();
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("covers every mutation of the four modules", () => {
    expect(mutations.length).toBe(46);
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

  it("tracks a ticket end to end", async () => {
    signIn(world.requester);
    const ticketId = await created(ticketActions.createTicketAction, {
      title: "เข้าระบบอีเมลไม่ได้",
      description: "รหัสผ่านถูกต้องแต่เข้าไม่ได้",
      categoryId: world.category,
      priority: "NORMAL",
    });

    signIn(world.leader.userId);
    await ok(ticketActions.assignTicketAction, {
      ticketId,
      personnelId: world.staff.personnelId,
    });

    signIn(world.staff.userId);
    await ok(ticketActions.startTicketAction, { ticketId });
    await ok(ticketActions.pauseTicketAction, { ticketId, reason: "รอผู้แจ้งให้ข้อมูล" });
    await ok(ticketActions.resumeTicketAction, { ticketId });
    await ok(ticketActions.escalateTicketAction, { ticketId, reason: "ต้องใช้ผู้ดูแลระบบ" });
    await ok(ticketActions.addTicketCommentAction, { ticketId, body: "กำลังตรวจสอบ" });
    await ok(ticketActions.resolveTicketAction, { ticketId, resolution: "ปลดล็อกบัญชี" });

    signIn(world.requester);
    await ok(ticketActions.rejectResolutionAction, { ticketId, reason: "ยังเข้าไม่ได้" });

    signIn(world.staff.userId);
    await ok(ticketActions.resolveTicketAction, { ticketId, resolution: "รีเซ็ตรหัสผ่าน" });

    signIn(world.requester);
    await ok(ticketActions.confirmTicketAction, { ticketId, rating: "4", comment: "ขอบคุณ" });

    await expect(
      prisma.ticket.findUniqueOrThrow({ where: { id: ticketId } }),
    ).resolves.toMatchObject({
      status: "CLOSED",
      satisfactionRating: 4,
      reopenCount: 1,
      escalationLevel: 1,
    });
    await expect(
      prisma.ticketHistory.count({ where: { ticketId, action: "STATUS" } }),
    ).resolves.toBe(8);
  });

  it("registers, transfers and maintains an asset traceably", async () => {
    signIn(world.head.userId);
    const assetId = await created(assetActions.registerAssetAction, {
      name: "เครื่องฉายภาพ",
      categoryId: world.assetCategory,
      departmentId: world.departmentA,
      locationId: world.store,
      purchasePrice: "32,500.00",
    });
    await ok(assetActions.transferAssetAction, {
      assetId,
      departmentId: world.departmentA,
      locationId: world.labRoom,
      holderPersonnelId: world.staff.personnelId,
      reason: "ใช้ในห้องเรียน",
    });
    await ok(assetActions.openAssetMaintenanceAction, {
      assetId,
      type: "CORRECTIVE",
      title: "หลอดภาพเสีย",
      startedOn: "2026-01-05",
      outOfService: "on",
    });
    const work = await prisma.assetMaintenance.findFirstOrThrow({ where: { assetId } });
    await ok(assetActions.completeAssetMaintenanceAction, {
      assetId,
      maintenanceId: work.id,
      completedOn: "2026-01-09",
      result: "เปลี่ยนหลอดภาพ",
      cost: "4500",
      resultingStatus: "IN_USE",
    });

    await expect(prisma.assetTransfer.count({ where: { assetId } })).resolves.toBe(2);
    await expect(prisma.asset.findUniqueOrThrow({ where: { id: assetId } })).resolves.toMatchObject(
      {
        status: "IN_USE",
        locationId: world.labRoom,
      },
    );
  });

  it("records an infrastructure incident through to closure", async () => {
    signIn(world.head.userId);
    const systemId = await created(infraActions.saveSystemAction, {
      code: "FW01",
      name: "ไฟร์วอลล์",
      type: "NETWORK_EQUIPMENT",
      status: "OPERATIONAL",
      criticality: "CRITICAL",
      departmentId: world.departmentA,
    });
    const incidentId = await created(infraActions.reportIncidentAction, {
      systemId,
      title: "เครือข่ายล่มทั้งอาคาร",
      description: "ไม่มีสัญญาณ",
      severity: "CRITICAL",
      occurredAt: "2026-01-05T08:30",
    });
    await ok(infraActions.investigateIncidentAction, { incidentId, note: "ตรวจสอบ log" });
    await ok(infraActions.resolveIncidentAction, {
      incidentId,
      resolution: "รีบูตอุปกรณ์",
      resolvedAt: "2026-01-05T09:15",
    });
    await ok(infraActions.closeIncidentAction, { incidentId, rootCause: "เฟิร์มแวร์ค้าง" });

    const incident = await prisma.infrastructureIncident.findUniqueOrThrow({
      where: { id: incidentId },
    });
    // The form's local time is Asia/Bangkok.
    expect(incident.occurredAt.toISOString()).toBe("2026-01-05T01:30:00.000Z");
    expect(incident.status).toBe("CLOSED");
  });

  it("returns validation messages without changing anything", async () => {
    signIn(world.requester);

    await expect(
      run(ticketActions.createTicketAction, {
        title: "ab",
        description: "รายละเอียด",
        categoryId: world.category,
        priority: "NORMAL",
      }),
    ).resolves.toEqual({ status: "error", message: "หัวข้อต้องมีอย่างน้อย 3 ตัวอักษร" });
    await expect(prisma.ticket.count()).resolves.toBe(0);
  });
});
