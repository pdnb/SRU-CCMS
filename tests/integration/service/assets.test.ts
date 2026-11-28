import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  assetReport,
  getAssetDetail,
  queryAssets,
} from "@/modules/asset-management/asset-query-service";
import {
  registerAsset,
  setAssetStatus,
  transferAsset,
  updateAsset,
  type RegisterAssetInput,
} from "@/modules/asset-management/asset-service";
import {
  cancelAssetMaintenance,
  completeAssetMaintenance,
  openAssetMaintenance,
} from "@/modules/asset-management/maintenance-service";
import { saveAssetCategory, saveAssetLocation } from "@/modules/asset-management/reference-service";
import { assetListQuerySchema } from "@/modules/asset-management/schemas";
import { listLinkableAssets } from "@/modules/helpdesk/ticket-query-service";
import { createTicket } from "@/modules/helpdesk/ticket-service";
import { seedIdentityData } from "../helpers/seed";
import { as, createServiceWorld, resetDatabaseRows, type ServiceWorld } from "../helpers/service";
import { day, makeUser } from "../helpers/work";

let world: ServiceWorld;

const row = (id: string) => prisma.asset.findUniqueOrThrow({ where: { id } });

const base = (): RegisterAssetInput => ({
  name: "คอมพิวเตอร์ตั้งโต๊ะ",
  categoryId: world.assetCategory,
  departmentId: world.departmentA,
  locationId: world.store,
});

const register = async (overrides: Partial<RegisterAssetInput> = {}, userId = world.head.userId) =>
  registerAsset({ ...base(), ...overrides }, ...(await as(userId)));

const transfer = async (
  id: string,
  change: { departmentId?: string; locationId?: string; holderPersonnelId?: string },
  userId = world.head.userId,
  reason = "ย้ายตามคำสั่ง",
) => {
  const asset = await row(id);
  return transferAsset(
    id,
    {
      departmentId: change.departmentId ?? asset.departmentId,
      locationId: "locationId" in change ? change.locationId : (asset.locationId ?? undefined),
      holderPersonnelId:
        "holderPersonnelId" in change
          ? change.holderPersonnelId
          : (asset.holderPersonnelId ?? undefined),
      reason,
    },
    ...(await as(userId)),
  );
};

const repair = async (
  assetId: string,
  options: { outOfService?: boolean; ticketId?: string } = {},
) =>
  openAssetMaintenance(
    assetId,
    {
      type: "CORRECTIVE",
      title: "เปลี่ยนฮาร์ดดิสก์",
      startedOn: day("2026-11-02"),
      outOfService: options.outOfService ?? true,
      ticketId: options.ticketId,
    },
    ...(await as(world.head.userId)),
  );

const finish = async (
  id: string,
  overrides: { resultingStatus?: "IN_STOCK" | "IN_USE" | "DAMAGED"; completedOn?: Date } = {},
) =>
  completeAssetMaintenance(
    id,
    {
      completedOn: day("2026-11-05"),
      result: "ใช้งานได้ปกติ",
      cost: "1500.50",
      resultingStatus: "IN_USE",
      ...overrides,
    },
    ...(await as(world.head.userId)),
  );

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createServiceWorld();
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

describe("unique identifiers", () => {
  it("issues a unique asset code, even when registering concurrently", async () => {
    const ids = await Promise.all(Array.from({ length: 8 }, () => register()));
    const codes = await Promise.all(ids.map(async (id) => (await row(id)).assetCode));

    expect(new Set(codes).size).toBe(8);
    expect(codes.every((code) => /^AST-25\d{2}-\d{6}$/.test(code))).toBe(true);
  });

  it("never lets the code change", async () => {
    const id = await register();

    await expect(
      prisma.asset.update({ where: { id }, data: { assetCode: "AST-HACK" } }),
    ).rejects.toThrow(/immutable/);
  });

  it("rejects a repeated government property number", async () => {
    await register({ propertyNumber: "7440-001-0001" });

    await expect(register({ propertyNumber: "7440-001-0001" })).rejects.toMatchObject({
      code: "DUPLICATE_ASSET",
    });
  });

  it("rejects a repeated serial number of the same manufacturer, ignoring case", async () => {
    await register({ manufacturer: "Dell", serialNumber: "ABC123" });

    await expect(register({ manufacturer: "DELL", serialNumber: "abc123" })).rejects.toMatchObject({
      code: "DUPLICATE_ASSET",
    });
    await expect(register({ manufacturer: "HP", serialNumber: "ABC123" })).resolves.toEqual(
      expect.any(String),
    );
  });
});

describe("registration", () => {
  it("records the first custody entry and status", async () => {
    const id = await register({
      holderPersonnelId: world.staff.personnelId,
      purchasePrice: "25900.00",
    });

    expect(await row(id)).toMatchObject({ status: "IN_USE" });
    expect((await row(id)).purchasePrice?.toFixed(2)).toBe("25900.00");
    await expect(prisma.assetTransfer.findMany({ where: { assetId: id } })).resolves.toEqual([
      expect.objectContaining({
        fromDepartmentId: null,
        toDepartmentId: world.departmentA,
        toLocationId: world.store,
        toHolderId: world.staff.personnelId,
        transferredById: world.head.userId,
      }),
    ]);
    await expect(prisma.assetStatusHistory.count({ where: { assetId: id } })).resolves.toBe(1);
  });

  it("is limited to the registrar's department and permission", async () => {
    await expect(register({ departmentId: world.departmentB })).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await expect(register({}, world.staff.userId)).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("refuses an inactive holder", async () => {
    await prisma.personnel.update({
      where: { id: world.colleague.personnelId },
      data: { status: "INACTIVE" },
    });

    await expect(
      register({ holderPersonnelId: world.colleague.personnelId }),
    ).rejects.toMatchObject({ code: "PERSONNEL_NOT_ACTIVE" });
  });

  it("edits descriptive fields only, with an audit of what changed", async () => {
    const id = await register();
    await updateAsset(
      id,
      { name: "คอมพิวเตอร์ห้องสมุด", categoryId: world.assetCategory },
      ...(await as(world.head.userId)),
    );

    expect(await row(id)).toMatchObject({
      name: "คอมพิวเตอร์ห้องสมุด",
      departmentId: world.departmentA,
      locationId: world.store,
    });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "asset.updated", entityId: id },
    });
    expect(audit.changes).toMatchObject({ name: { before: "คอมพิวเตอร์ตั้งโต๊ะ" } });
  });
});

describe("transfers", () => {
  it("keeps the full chain of custody", async () => {
    const id = await register();
    await transfer(id, { holderPersonnelId: world.staff.personnelId });
    await transfer(id, {
      holderPersonnelId: world.colleague.personnelId,
      locationId: world.labRoom,
    });
    await transfer(id, { holderPersonnelId: undefined });

    const chain = await prisma.assetTransfer.findMany({
      where: { assetId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(chain.map((entry) => [entry.fromHolderId, entry.toHolderId])).toEqual([
      [null, null],
      [null, world.staff.personnelId],
      [world.staff.personnelId, world.colleague.personnelId],
      [world.colleague.personnelId, null],
    ]);
    expect(chain.every((entry) => entry.reason && entry.transferredById)).toBe(true);
    expect((await row(id)).status).toBe("IN_STOCK");
  });

  it("needs a reason and an actual change", async () => {
    const id = await register();

    await expect(transfer(id, {})).rejects.toMatchObject({ code: "NOTHING_TO_TRANSFER" });
    await expect(
      transfer(id, { locationId: world.labRoom }, world.head.userId, " "),
    ).rejects.toMatchObject({ code: "REASON_REQUIRED" });
  });

  it("requires authority over both departments", async () => {
    const id = await register();

    await expect(transfer(id, { departmentId: world.departmentB })).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await transfer(id, { departmentId: world.departmentB }, world.deputy.userId);
    expect((await row(id)).departmentId).toBe(world.departmentB);
    // It left the head's unit, so it is no longer visible to them.
    await expect(transfer(id, { departmentId: world.departmentA })).rejects.toMatchObject({
      code: "ASSET_NOT_FOUND",
    });
  });

  it("cannot rewrite custody history", async () => {
    const id = await register();

    await expect(prisma.assetTransfer.deleteMany({ where: { assetId: id } })).rejects.toThrow(
      /append-only/,
    );
  });

  it("applies two simultaneous transfers one after the other", async () => {
    const id = await register();
    await Promise.all([
      transfer(id, { holderPersonnelId: world.staff.personnelId }),
      transfer(id, { holderPersonnelId: world.colleague.personnelId }),
    ]);

    const chain = await prisma.assetTransfer.findMany({
      where: { assetId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(chain).toHaveLength(3);
    // Each hop starts where the previous one ended.
    const second = chain.find((entry) => entry.fromHolderId !== null)!;
    const first = chain.find((entry) => entry.toHolderId === second.fromHolderId)!;
    expect(first.fromHolderId).toBeNull();
    expect((await row(id)).holderPersonnelId).toBe(second.toHolderId);
  });
});

describe("status", () => {
  it("records each change with its reason", async () => {
    const id = await register();
    const head = await as(world.head.userId);

    await setAssetStatus(id, "DAMAGED", "จอแตก", ...head);

    await expect(
      prisma.assetStatusHistory.findFirstOrThrow({ where: { assetId: id, toStatus: "DAMAGED" } }),
    ).resolves.toMatchObject({ fromStatus: "IN_STOCK", reason: "จอแตก" });
    await expect(setAssetStatus(id, "IN_USE", "", ...head)).rejects.toMatchObject({
      code: "REASON_REQUIRED",
    });
  });

  it("retires only an asset that has been returned and has no open work", async () => {
    const id = await register({ holderPersonnelId: world.staff.personnelId });
    const head = await as(world.head.userId);

    await expect(setAssetStatus(id, "RETIRED", "จำหน่าย", ...head)).rejects.toMatchObject({
      code: "ASSET_STILL_HELD",
    });
    await transfer(id, { holderPersonnelId: undefined });
    const work = await repair(id, { outOfService: false });
    await expect(setAssetStatus(id, "RETIRED", "จำหน่าย", ...head)).rejects.toMatchObject({
      code: "ASSET_HAS_OPEN_WORK",
    });
    await finish(work, { resultingStatus: undefined });
    await setAssetStatus(id, "RETIRED", "จำหน่าย", ...head);

    await expect(setAssetStatus(id, "IN_USE", "กลับมา", ...head)).rejects.toMatchObject({
      code: "INVALID_ASSET_STATUS",
    });
    await expect(transfer(id, { locationId: world.labRoom })).rejects.toMatchObject({
      code: "ASSET_UNAVAILABLE",
    });
    await expect(repair(id)).rejects.toMatchObject({ code: "ASSET_UNAVAILABLE" });
  });
});

describe("maintenance", () => {
  it("takes an asset out of service and returns it with a result and cost", async () => {
    const id = await register();
    const work = await repair(id);
    expect((await row(id)).status).toBe("UNDER_MAINTENANCE");

    await finish(work);

    expect((await row(id)).status).toBe("IN_USE");
    const record = await prisma.assetMaintenance.findUniqueOrThrow({ where: { id: work } });
    expect(record).toMatchObject({ status: "COMPLETED", closedById: world.head.userId });
    expect(record.cost?.toFixed(2)).toBe("1500.50");
    await expect(prisma.assetStatusHistory.count({ where: { assetId: id } })).resolves.toBe(3);
  });

  it("restores the previous status when cancelled", async () => {
    const id = await register({ holderPersonnelId: world.staff.personnelId });
    const work = await repair(id);
    await cancelAssetMaintenance(work, "ส่งผิดเครื่อง", ...(await as(world.head.userId)));

    expect((await row(id)).status).toBe("IN_USE");
  });

  it("allows only one open repair that takes the asset out of service", async () => {
    const id = await register();
    await repair(id);

    await expect(repair(id)).rejects.toMatchObject({ code: "ALREADY_IN_MAINTENANCE" });
    await expect(repair(id, { outOfService: false })).resolves.toEqual(expect.any(String));
  });

  it("validates how the work is closed", async () => {
    const id = await register();
    const work = await repair(id);

    await expect(finish(work, { completedOn: day("2026-11-01") })).rejects.toMatchObject({
      code: "INVALID_DATE_RANGE",
    });
    await expect(finish(work, { resultingStatus: undefined })).rejects.toMatchObject({
      code: "RESULTING_STATUS_REQUIRED",
    });
    await expect(finish(work, { completedOn: day("2999-01-01") })).rejects.toMatchObject({
      code: "DATE_IN_FUTURE",
    });
  });

  it("cannot be changed once closed", async () => {
    const id = await register();
    const work = await repair(id);
    await finish(work);

    await expect(finish(work)).rejects.toMatchObject({ code: "MAINTENANCE_CLOSED" });
    await expect(
      prisma.assetMaintenance.update({ where: { id: work }, data: { cost: 0 } }),
    ).rejects.toThrow(/immutable/);
    await expect(prisma.assetMaintenance.delete({ where: { id: work } })).rejects.toThrow(
      /immutable/,
    );
  });

  it("links a repair to the ticket that reported it", async () => {
    const id = await register({ holderPersonnelId: world.staff.personnelId });
    const ticketId = await createTicket(
      {
        title: "เครื่องเปิดไม่ติด",
        description: "กดปุ่มแล้วเงียบ",
        categoryId: world.category,
        priority: "NORMAL",
        assetId: id,
      },
      ...(await as(world.staff.userId)),
    );
    await repair(id, { ticketId });

    const detail = await getAssetDetail(id, (await as(world.head.userId))[1]);
    expect(detail.tickets.map((ticket) => ticket.id)).toEqual([ticketId]);
    expect(detail.maintenance[0]?.ticketNo).toMatch(/^TKT-/);
  });

  it("refuses a ticket about a different asset", async () => {
    const mine = await register({ holderPersonnelId: world.staff.personnelId });
    const other = await register();
    const ticketId = await createTicket(
      {
        title: "เครื่องช้า",
        description: "ช้ามาก",
        categoryId: world.category,
        priority: "NORMAL",
        assetId: mine,
      },
      ...(await as(world.staff.userId)),
    );

    await expect(repair(other, { ticketId })).rejects.toMatchObject({ code: "TICKET_MISMATCH" });
  });
});

describe("visibility and reports", () => {
  const codes = async (userId: string) => {
    const result = await queryAssets((await as(userId))[1], assetListQuerySchema.parse({}));
    return result.rows.map((asset) => asset.id).sort();
  };

  it("shows a unit its assets and a person what they hold", async () => {
    const stocked = await register();
    const held = await register({ holderPersonnelId: world.staff.personnelId });
    const other = await register({ departmentId: world.departmentB }, world.deputy.userId);

    await expect(codes(world.head.userId)).resolves.toEqual([stocked, held].sort());
    await expect(codes(world.staff.userId)).resolves.toEqual([held]);
    await expect(codes(world.auditor.userId)).resolves.toEqual([stocked, held, other].sort());
    await expect(codes(world.requester)).resolves.toEqual([]);
    await expect(getAssetDetail(stocked, (await as(world.staff.userId))[1])).rejects.toMatchObject({
      code: "ASSET_NOT_FOUND",
    });
  });

  it("filters, searches and sorts on the server", async () => {
    await register({ name: "เครื่องพิมพ์", serialNumber: "PRN-9" });
    const damaged = await register();
    await setAssetStatus(damaged, "DAMAGED", "เสีย", ...(await as(world.head.userId)));
    const [, context] = await as(world.admin);

    await expect(
      queryAssets(context, assetListQuerySchema.parse({ q: "prn-9" })),
    ).resolves.toMatchObject({ total: 1 });
    const result = await queryAssets(context, assetListQuerySchema.parse({ status: "DAMAGED" }));
    expect(result.rows.map((asset) => asset.id)).toEqual([damaged]);
  });

  it("reports counts, exact value and expiring warranties from visible records", async () => {
    await register({ purchasePrice: "0.10", warrantyEndDate: day("2026-12-31") });
    await register({ purchasePrice: "0.20", warrantyEndDate: day("2028-01-01") });
    await register(
      { departmentId: world.departmentB, purchasePrice: "100.00" },
      world.deputy.userId,
    );

    const report = await assetReport((await as(world.head.userId))[1], day("2026-11-28"));

    expect(report).toMatchObject({ total: 2, totalValue: "0.30" });
    expect(report.byStatus).toEqual([{ status: "IN_STOCK", count: 2 }]);
    expect(report.byCategory).toEqual([{ name: "คอมพิวเตอร์", count: 2 }]);
    expect(report.warrantyExpiring).toHaveLength(1);
  });
});

describe("assets offered when filing a ticket", () => {
  const offered = async (userId: string) =>
    (await listLinkableAssets((await as(userId))[1])).map((asset) => asset.id).sort();

  it("includes everything an organisation-wide reader may see", async () => {
    const stocked = await register();
    const other = await register({ departmentId: world.departmentB }, world.deputy.userId);

    await expect(offered(world.deputy.userId)).resolves.toEqual([stocked, other].sort());
  });

  it("offers a person without registry access only what they hold", async () => {
    await register();
    const held = await register({ holderPersonnelId: world.staff.personnelId });

    await expect(offered(world.staff.userId)).resolves.toEqual([held]);
    await expect(offered(world.requester)).resolves.toEqual([]);
  });
});

describe("asset reference data", () => {
  const location = { code: "SERVER_ROOM", name: "ห้องเซิร์ฟเวอร์", isActive: true };

  it("is administered centrally", async () => {
    await expect(
      saveAssetLocation(null, location, ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ httpStatus: 403 });
    const admin = await as(world.admin);
    await saveAssetLocation(null, location, ...admin);
    await expect(saveAssetLocation(null, location, ...admin)).rejects.toMatchObject({
      code: "DUPLICATE_CODE",
    });
    await expect(
      saveAssetCategory(null, { code: "PRINTER", name: "เครื่องพิมพ์", isActive: true }, ...admin),
    ).resolves.toEqual(expect.any(String));
  });

  it("blocks new assets in a retired category but keeps existing ones editable", async () => {
    const id = await register();
    await saveAssetCategory(
      world.assetCategory,
      { code: "COMPUTER", name: "คอมพิวเตอร์", isActive: false },
      ...(await as(world.admin)),
    );

    await expect(register()).rejects.toMatchObject({ code: "CATEGORY_UNAVAILABLE" });
    await expect(
      updateAsset(
        id,
        { name: "ชื่อใหม่", categoryId: world.assetCategory },
        ...(await as(world.head.userId)),
      ),
    ).resolves.toBeUndefined();
  });

  it("lets an ALL-scope role without the permission do nothing", async () => {
    const auditor = await makeUser([["AUDITOR", "ALL"]]);

    await expect(register({}, auditor.userId)).rejects.toMatchObject({ httpStatus: 403 });
  });
});
