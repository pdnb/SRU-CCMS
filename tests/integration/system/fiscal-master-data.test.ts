import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  createFiscalYear,
  getCurrentFiscalYear,
  setCurrentFiscalYear,
  setFiscalYearClosed,
} from "@/modules/system/fiscal-year-service";
import {
  createMasterDataCategory,
  createMasterDataItem,
  deleteMasterDataCategory,
  deleteMasterDataItem,
  listMasterDataOptions,
  updateMasterDataCategory,
  updateMasterDataItem,
} from "@/modules/system/master-data-service";
import { fiscalYearCreateSchema } from "@/modules/system/schemas";
import { clearUsers, createActor, seedIdentityData } from "../helpers/seed";
import { actorOf, day } from "../helpers/organization";

describe("fiscal years and master data (PostgreSQL)", () => {
  let actorId: string;
  const actor = () => actorOf(actorId);

  const clear = async () => {
    await prisma.fiscalYear.deleteMany();
    await prisma.masterDataCategory.deleteMany();
  };

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    await clear();
    await clearUsers();
    actorId = await createActor();
  });

  afterAll(async () => {
    await clear();
    await clearUsers();
    await prisma.$disconnect();
  });

  const create = async (year: number, isCurrent = false) =>
    createFiscalYear(fiscalYearCreateSchema.parse({ year, isCurrent }), actor());

  it("derives 1 October to 30 September from the Buddhist year", async () => {
    const id = await create(2570);

    const row = await prisma.fiscalYear.findUniqueOrThrow({ where: { id } });
    expect(row.startDate.toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(row.endDate.toISOString()).toBe("2027-09-30T00:00:00.000Z");
  });

  it("makes the database refuse a non-Thai fiscal range", async () => {
    await expect(
      prisma.fiscalYear.create({
        data: { year: 2570, startDate: day("2027-01-01"), endDate: day("2027-12-31") },
      }),
    ).rejects.toThrow();
  });

  it("keeps exactly one current year and never a closed one", async () => {
    await prisma.fiscalYear.deleteMany();
    const make = (year: number) =>
      prisma.fiscalYear.create({
        data: {
          year,
          startDate: day(`${year - 544}-10-01`),
          endDate: day(`${year - 543}-09-30`),
        },
      });
    const first = (await make(2569)).id;
    const second = (await make(2570)).id;
    await setCurrentFiscalYear(first, actor());
    await setCurrentFiscalYear(second, actor());

    expect((await getCurrentFiscalYear())?.id).toBe(second);
    expect(await prisma.fiscalYear.count({ where: { isCurrent: true } })).toBe(1);

    await setFiscalYearClosed(first, true, actor());
    await expect(setCurrentFiscalYear(first, actor())).rejects.toMatchObject({
      code: "FISCAL_YEAR_CLOSED",
    });

    await setFiscalYearClosed(second, true, actor());
    expect(await getCurrentFiscalYear()).toBeNull();
  });

  it("rejects a duplicate fiscal year", async () => {
    await create(2570);

    await expect(create(2570)).rejects.toMatchObject({ code: "DUPLICATE_FISCAL_YEAR" });
  });

  it("serves only active items, in order", async () => {
    const categoryId = await createMasterDataCategory(
      { code: "PROJECT_TYPE", name: "ประเภทโครงการ", isSystem: false },
      actor(),
    );
    const item = (code: string, sortOrder: number) => ({
      categoryId,
      code,
      label: code,
      sortOrder,
      isActive: true,
    });
    await createMasterDataItem(item("B", 2), actor());
    await createMasterDataItem(item("A", 1), actor());
    const hiddenId = await createMasterDataItem(item("C", 3), actor());
    await updateMasterDataItem(hiddenId, { ...item("C", 3), isActive: false }, actor());

    expect((await listMasterDataOptions("PROJECT_TYPE")).map((row) => row.code)).toEqual([
      "A",
      "B",
    ]);
  });

  describe("system master data", () => {
    const item = { code: "KEEP", label: "คงไว้", sortOrder: 1, isActive: true };
    let categoryId: string;
    let itemId: string;

    beforeEach(async () => {
      categoryId = await createMasterDataCategory(
        { code: "SYS_TYPE", name: "หมวดระบบ", isSystem: true },
        actor(),
      );
      itemId = await createMasterDataItem({ ...item, categoryId }, actor());
    });

    it("cannot be deleted", async () => {
      await expect(deleteMasterDataCategory(categoryId, actor())).rejects.toMatchObject({
        code: "MASTER_DATA_SYSTEM_CATEGORY",
      });
      await expect(deleteMasterDataItem(itemId, actor())).rejects.toMatchObject({
        code: "MASTER_DATA_SYSTEM_ITEM",
      });
    });

    it("keeps its category code, which application code depends on", async () => {
      await expect(
        updateMasterDataCategory(
          categoryId,
          { code: "RENAMED", name: "หมวดระบบ", isSystem: false },
          actor(),
        ),
      ).rejects.toMatchObject({ code: "MASTER_DATA_CODE_IMMUTABLE" });
    });

    it("keeps its item codes but allows relabelling", async () => {
      await expect(
        updateMasterDataItem(itemId, { ...item, categoryId, code: "CHANGED" }, actor()),
      ).rejects.toMatchObject({ code: "MASTER_DATA_CODE_IMMUTABLE" });

      await updateMasterDataItem(itemId, { ...item, categoryId, label: "ชื่อใหม่" }, actor());
      expect((await listMasterDataOptions("SYS_TYPE"))[0]?.label).toBe("ชื่อใหม่");
    });
  });
});
