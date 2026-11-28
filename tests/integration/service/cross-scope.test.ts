/**
 * A user who may read everything but change only their own unit. Visibility
 * cannot protect other units here, so each write must check authority itself.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  registerAsset,
  setAssetStatus,
  transferAsset,
  updateAsset,
} from "@/modules/asset-management/asset-service";
import { openAssetMaintenance } from "@/modules/asset-management/maintenance-service";
import {
  cancelIncident,
  closeIncident,
  reportIncident,
} from "@/modules/infrastructure/incident-service";
import { openSystemMaintenance } from "@/modules/infrastructure/maintenance-service";
import { saveSystem } from "@/modules/infrastructure/system-service";
import { installDevice, recordInspection, saveLaboratory } from "@/modules/laboratory/lab-service";
import { seedIdentityData } from "../helpers/seed";
import { as, createServiceWorld, resetDatabaseRows, type ServiceWorld } from "../helpers/service";
import { day, makeUser, type Member } from "../helpers/work";

let world: ServiceWorld;
/** Reads organisation-wide (AUDITOR) and heads department A only. */
let mixed: Member;

const OUT_OF_SCOPE = { code: "OUT_OF_SCOPE" };

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createServiceWorld();
  mixed = await makeUser(
    [
      ["AUDITOR", "ALL"],
      ["DEPARTMENT_HEAD", "DEPARTMENT"],
    ],
    { departmentId: world.departmentA },
  );
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

describe("assets of another unit", () => {
  let asset: string;

  beforeEach(async () => {
    asset = await registerAsset(
      { name: "เครื่องหน่วย ข", categoryId: world.assetCategory, departmentId: world.departmentB },
      ...(await as(world.admin)),
    );
  });

  it("cannot be taken over by a transfer", async () => {
    await expect(
      transferAsset(
        asset,
        { departmentId: world.departmentA, reason: "ดึงมาใช้" },
        ...(await as(mixed.userId)),
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("cannot be edited, restated or maintained", async () => {
    const who = await as(mixed.userId);

    await expect(
      updateAsset(asset, { name: "แก้ชื่อ", categoryId: world.assetCategory }, ...who),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
    await expect(setAssetStatus(asset, "DAMAGED", "ทดสอบ", ...who)).rejects.toMatchObject(
      OUT_OF_SCOPE,
    );
    await expect(
      openAssetMaintenance(
        asset,
        { type: "CORRECTIVE", title: "ซ่อม", startedOn: day("2026-11-02"), outOfService: false },
        ...who,
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });
});

describe("rooms and systems of another unit", () => {
  const room = () => ({
    code: "LAB_B",
    name: "ห้องหน่วย ข",
    departmentId: world.departmentB,
    locationId: world.labRoom,
    capacity: 20,
    status: "ACTIVE" as const,
  });
  const server = () => ({
    code: "SRV_B",
    name: "แม่ข่ายหน่วย ข",
    type: "SERVER" as const,
    status: "OPERATIONAL" as const,
    criticality: "LOW" as const,
    departmentId: world.departmentB,
  });

  it("cannot be moved into the user's own unit", async () => {
    const admin = await as(world.admin);
    const lab = await saveLaboratory(null, room(), ...admin);
    const system = await saveSystem(null, server(), ...admin);
    const who = await as(mixed.userId);

    await expect(
      saveLaboratory(lab, { ...room(), departmentId: world.departmentA }, ...who),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
    await expect(
      saveSystem(system, { ...server(), departmentId: world.departmentA }, ...who),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("cannot be changed or inspected", async () => {
    const admin = await as(world.admin);
    const lab = await saveLaboratory(null, room(), ...admin);
    const system = await saveSystem(null, server(), ...admin);
    const asset = await registerAsset(
      { name: "เครื่อง ก", categoryId: world.assetCategory, departmentId: world.departmentA },
      ...admin,
    );
    const who = await as(mixed.userId);

    await expect(
      installDevice(lab, { assetId: asset, position: "PC-01" }, ...who),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
    await expect(
      recordInspection(
        lab,
        { inspectedOn: day("2026-11-02"), result: "PASS", computersTotal: 1, computersWorking: 1 },
        ...who,
      ),
    ).rejects.toMatchObject({ httpStatus: 403 });
    await expect(
      openSystemMaintenance(
        system,
        { type: "CORRECTIVE", title: "ซ่อม", startedOn: day("2026-11-02") },
        ...who,
      ),
    ).rejects.toMatchObject(OUT_OF_SCOPE);
  });

  it("keeps incidents under the control of the owning unit", async () => {
    const admin = await as(world.admin);
    const system = await saveSystem(null, server(), ...admin);
    const incident = await reportIncident(
      {
        systemId: system,
        title: "ระบบล่ม",
        description: "ไม่ตอบสนอง",
        severity: "LOW",
        occurredAt: new Date("2026-01-05T01:00:00.000Z"),
      },
      ...admin,
    );
    const who = await as(mixed.userId);

    await expect(cancelIncident(incident, "แจ้งผิด", ...who)).rejects.toMatchObject({
      httpStatus: 403,
    });
    await expect(closeIncident(incident, "สาเหตุ", ...who)).rejects.toMatchObject({
      httpStatus: 403,
    });
  });
});
