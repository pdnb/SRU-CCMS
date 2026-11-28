import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  registerAsset,
  setAssetStatus,
  transferAsset,
} from "@/modules/asset-management/asset-service";
import {
  completeAssetMaintenance,
  openAssetMaintenance,
} from "@/modules/asset-management/maintenance-service";
import {
  cancelUsage,
  installDevice,
  recordInspection,
  recordUsage,
  removeDevice,
  saveLaboratory,
  type LaboratoryInput,
} from "@/modules/laboratory/lab-service";
import { getLaboratoryDetail, queryLaboratories } from "@/modules/laboratory/lab-query-service";
import { labListQuerySchema } from "@/modules/laboratory/schemas";
import { seedIdentityData } from "../helpers/seed";
import { as, createServiceWorld, resetDatabaseRows, type ServiceWorld } from "../helpers/service";
import { day } from "../helpers/work";

let world: ServiceWorld;
let lab: string;

const at = (time: string) => new Date(`2026-11-02T${time}:00+07:00`);

const labInput = (overrides: Partial<LaboratoryInput> = {}): LaboratoryInput => ({
  code: "LAB301",
  name: "ห้องปฏิบัติการคอมพิวเตอร์ 301",
  departmentId: world.departmentA,
  locationId: world.labRoom,
  caretakerPersonnelId: world.staff.personnelId,
  capacity: 40,
  status: "ACTIVE",
  ...overrides,
});

const computer = async (departmentId = world.departmentA) =>
  registerAsset(
    {
      name: "คอมพิวเตอร์",
      categoryId: world.assetCategory,
      departmentId,
      locationId: world.store,
    },
    ...(await as(world.admin)),
  );

const install = async (
  assetId: string,
  position: string,
  labId = lab,
  userId = world.head.userId,
) => installDevice(labId, { assetId, position }, ...(await as(userId)));

const asset = (id: string) => prisma.asset.findUniqueOrThrow({ where: { id } });

const usage = async (from: string, to: string, userId = world.staff.userId) =>
  recordUsage(
    lab,
    { startsAt: at(from), endsAt: at(to), purpose: "การเรียนการสอน", attendeeCount: 30 },
    ...(await as(userId)),
  );

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createServiceWorld();
  lab = await saveLaboratory(null, labInput(), ...(await as(world.head.userId)));
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

describe("laboratory registry", () => {
  it("is limited to managers of the responsible department", async () => {
    const other = labInput({
      code: "LAB9",
      departmentId: world.departmentB,
      locationId: world.store,
    });

    await expect(
      saveLaboratory(null, other, ...(await as(world.head.userId))),
    ).rejects.toMatchObject({ code: "OUT_OF_SCOPE" });
    await expect(
      saveLaboratory(null, other, ...(await as(world.staff.userId))),
    ).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("allows one laboratory per room and a unique code", async () => {
    const head = await as(world.head.userId);

    await expect(saveLaboratory(null, labInput({ code: "LAB2" }), ...head)).rejects.toMatchObject({
      code: "DUPLICATE_LAB",
    });
    await expect(
      saveLaboratory(null, labInput({ locationId: world.store }), ...head),
    ).rejects.toMatchObject({ code: "DUPLICATE_LAB" });
  });

  it("is visible to its unit and its caretaker only", async () => {
    const seen = async (userId: string) =>
      (await queryLaboratories((await as(userId))[1], labListQuerySchema.parse({}))).total;

    await expect(seen(world.head.userId)).resolves.toBe(1);
    await expect(seen(world.staff.userId)).resolves.toBe(1);
    await expect(seen(world.auditor.userId)).resolves.toBe(1);
    await expect(seen(world.colleague.userId)).resolves.toBe(0);
    await expect(
      getLaboratoryDetail(lab, (await as(world.colleague.userId))[1]),
    ).rejects.toMatchObject({ code: "LAB_NOT_FOUND" });
  });
});

describe("computer inventory", () => {
  it("installs a registered asset and records its move into the room", async () => {
    const id = await computer();
    await install(id, "PC-01");

    expect((await asset(id)).locationId).toBe(world.labRoom);
    await expect(
      prisma.assetTransfer.findFirstOrThrow({
        where: { assetId: id, toLocationId: world.labRoom },
      }),
    ).resolves.toMatchObject({ fromLocationId: world.store });
    const detail = await getLaboratoryDetail(lab, (await as(world.head.userId))[1]);
    expect(detail.devices.map((device) => device.position)).toEqual(["PC-01"]);
  });

  it("keeps one device per position and one room per device", async () => {
    const first = await computer();
    await install(first, "PC-01");

    await expect(install(await computer(), "pc-01")).rejects.toMatchObject({
      code: "POSITION_IN_USE",
    });
    await expect(install(first, "PC-02")).rejects.toMatchObject({
      code: "ASSET_ALREADY_INSTALLED",
    });
  });

  it("refuses assets outside the manager's scope or no longer available", async () => {
    await expect(install(await computer(world.departmentB), "PC-01")).rejects.toMatchObject({
      code: "ASSET_NOT_FOUND",
    });

    const lost = await computer();
    await setAssetStatus(lost, "LOST", "หาไม่พบ", ...(await as(world.head.userId)));
    await expect(install(lost, "PC-01")).rejects.toMatchObject({ code: "ASSET_UNAVAILABLE" });
  });

  it("must be removed before the asset can be moved or retired", async () => {
    const id = await computer();
    await install(id, "PC-01");
    const head = await as(world.head.userId);
    const move = () =>
      transferAsset(
        id,
        { departmentId: world.departmentA, locationId: world.store, reason: "ย้ายกลับ" },
        ...head,
      );

    await expect(move()).rejects.toMatchObject({ code: "ASSET_IN_LAB" });
    await expect(setAssetStatus(id, "RETIRED", "จำหน่าย", ...head)).rejects.toMatchObject({
      code: "ASSET_IN_LAB",
    });

    const device = await prisma.labDevice.findFirstOrThrow({ where: { assetId: id } });
    await removeDevice(device.id, "ย้ายไปซ่อม", ...head);
    await expect(move()).resolves.toBeUndefined();
    await expect(
      prisma.labDevice.findUniqueOrThrow({ where: { id: device.id } }),
    ).resolves.toMatchObject({ removeReason: "ย้ายไปซ่อม", removedById: world.head.userId });
  });

  it("shows maintenance done while the machine was in the room", async () => {
    const id = await computer();
    const head = await as(world.head.userId);
    const work = async (title: string, startedOn: Date) => {
      const record = await openAssetMaintenance(
        id,
        { type: "CORRECTIVE", title, startedOn, outOfService: false },
        ...head,
      );
      await completeAssetMaintenance(record, { completedOn: startedOn, result: "ปกติ" }, ...head);
    };

    await work("ก่อนติดตั้ง", day("2020-01-05"));
    await installDevice(lab, { assetId: id, position: "PC-01" }, ...head, day("2026-01-01"));
    await work("ระหว่างอยู่ในห้อง", day("2026-02-01"));

    const detail = await getLaboratoryDetail(lab, head[1]);
    expect(detail.maintenance.map((record) => record.title)).toEqual(["ระหว่างอยู่ในห้อง"]);
  });
});

describe("room inspection", () => {
  const inspect = async (
    userId: string,
    overrides: Partial<Parameters<typeof recordInspection>[1]> = {},
  ) =>
    recordInspection(
      lab,
      {
        inspectedOn: day("2026-11-02"),
        result: "PASS",
        computersTotal: 40,
        computersWorking: 40,
        ...overrides,
      },
      ...(await as(userId)),
    );

  it("may be recorded by the caretaker or a manager, not another person", async () => {
    await expect(inspect(world.staff.userId)).resolves.toEqual(expect.any(String));
    await expect(inspect(world.head.userId)).resolves.toEqual(expect.any(String));
    await expect(inspect(world.colleague.userId)).rejects.toMatchObject({
      code: "LAB_NOT_FOUND",
    });
    await expect(inspect(world.auditor.userId)).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("validates counts, notes and date", async () => {
    await expect(inspect(world.staff.userId, { computersWorking: 41 })).rejects.toMatchObject({
      code: "INVALID_COUNT",
    });
    await expect(
      inspect(world.staff.userId, { result: "ISSUES", computersWorking: 38 }),
    ).rejects.toMatchObject({ code: "NOTES_REQUIRED" });
    await expect(
      inspect(world.staff.userId, { inspectedOn: day("2999-01-01") }),
    ).rejects.toMatchObject({ code: "DATE_IN_FUTURE" });
  });

  it("cannot be rewritten", async () => {
    const id = await inspect(world.staff.userId);

    await expect(
      prisma.labInspection.update({ where: { id }, data: { computersWorking: 0 } }),
    ).rejects.toThrow(/append-only/);
  });
});

describe("laboratory usage", () => {
  it("rejects overlapping sessions but allows back-to-back ones", async () => {
    await usage("09:00", "11:00");

    await expect(usage("10:59", "12:00")).rejects.toMatchObject({ code: "LAB_TIME_CONFLICT" });
    await expect(usage("11:00", "12:00")).resolves.toEqual(expect.any(String));
  });

  it("lets only one of two simultaneous overlapping records in", async () => {
    const results = await Promise.allSettled([usage("13:00", "15:00"), usage("14:00", "16:00")]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("frees the slot when cancelled by the recorder or a manager", async () => {
    const id = await usage("09:00", "11:00");

    await expect(cancelUsage(id, ...(await as(world.colleague.userId)))).rejects.toMatchObject({
      httpStatus: 404,
    });
    await cancelUsage(id, ...(await as(world.staff.userId)));
    await expect(usage("09:00", "11:00")).resolves.toEqual(expect.any(String));
  });

  it("validates the period and requires an open room", async () => {
    await expect(usage("11:00", "11:00")).rejects.toMatchObject({ code: "INVALID_PERIOD" });
    await saveLaboratory(lab, labInput({ status: "CLOSED" }), ...(await as(world.head.userId)));
    await expect(usage("09:00", "10:00")).rejects.toMatchObject({ code: "LAB_NOT_ACTIVE" });
  });
});
