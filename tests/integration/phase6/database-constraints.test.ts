/**
 * The last line of defence: these statements bypass every service check and must
 * still be refused by PostgreSQL.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { seedIdentityData } from "../helpers/seed";
import { createPhase6World, day, type Phase6World } from "../helpers/phase6";
import { resetDatabaseRows } from "../helpers/work";

let world: Phase6World;
let planId: string;
let itemId: string;

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createPhase6World();
  planId = (
    await prisma.budgetPlan.create({
      data: {
        code: "DB_PLAN",
        name: "แผน",
        fiscalYearId: world.fiscalYear,
        departmentId: world.departmentA,
        fundingSource: "GOVERNMENT",
        totalAmount: "1000.00",
        status: "ACTIVE",
        createdById: world.admin,
      },
    })
  ).id;
  itemId = (await makeItem("รายการ")).id;
  await ledger("ALLOCATION", "600.00");
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const makeItem = (name: string) =>
  prisma.budgetItem.create({ data: { planId, categoryId: world.operating, name } });

type LedgerType =
  "ALLOCATION" | "REDUCTION" | "TRANSFER_IN" | "TRANSFER_OUT" | "EXPENDITURE" | "REVERSAL";

const ledger = (type: LedgerType, amount: string, over: Record<string, unknown> = {}) =>
  prisma.budgetTransaction.create({
    data: {
      itemId,
      type,
      amount,
      transactionDate: day("2026-03-01"),
      documentNo: "D-1",
      description: "ทดสอบ",
      createdById: world.admin,
      ...over,
    },
  });

const amounts = async () => {
  const item = await prisma.budgetItem.findUniqueOrThrow({ where: { id: itemId } });
  return [item.allocatedAmount.toFixed(2), item.spentAmount.toFixed(2)];
};

describe("budget integrity in the database", () => {
  it("derives balances from the ledger", async () => {
    await ledger("EXPENDITURE", "100.00");

    expect(await amounts()).toEqual(["600.00", "100.00"]);
  });

  it("refuses to overspend or to reduce spent money", async () => {
    await ledger("EXPENDITURE", "500.00");

    await expect(ledger("EXPENDITURE", "100.01")).rejects.toThrow(/budget_items_balance/);
    await expect(ledger("REDUCTION", "100.01")).rejects.toThrow(/budget_items_balance/);
    expect(await amounts()).toEqual(["600.00", "500.00"]);
  });

  it("refuses allocation beyond the ceiling", async () => {
    await expect(ledger("ALLOCATION", "400.01")).rejects.toThrow(/ceiling/);
  });

  it("refuses direct edits of balances", async () => {
    await expect(
      prisma.budgetItem.update({ where: { id: itemId }, data: { allocatedAmount: "999.00" } }),
    ).rejects.toThrow(/maintained by the ledger/);
    await expect(
      prisma.budgetItem.create({
        data: { planId, categoryId: world.operating, name: "แอบ", allocatedAmount: "1.00" },
      }),
    ).rejects.toThrow(/start at zero/);
  });

  it("keeps the ledger append-only", async () => {
    const row = await prisma.budgetTransaction.findFirstOrThrow();

    await expect(
      prisma.budgetTransaction.update({ where: { id: row.id }, data: { description: "แก้" } }),
    ).rejects.toThrow();
    await expect(prisma.budgetTransaction.delete({ where: { id: row.id } })).rejects.toThrow();
  });

  it("refuses a reversal that does not match its expenditure", async () => {
    const spent = await ledger("EXPENDITURE", "100.00");

    await expect(ledger("REVERSAL", "40.00", { reversesId: spent.id })).rejects.toThrow(/in full/);
    await ledger("REVERSAL", "100.00", { reversesId: spent.id });
    await expect(ledger("REVERSAL", "100.00", { reversesId: spent.id })).rejects.toThrow();
  });

  it("refuses a transfer with only one leg", async () => {
    await expect(ledger("TRANSFER_OUT", "10.00", { transferId: randomUUID() })).rejects.toThrow(
      /unbalanced/,
    );
    expect(await amounts()).toEqual(["600.00", "0.00"]);
  });

  it("refuses spending outside an active plan", async () => {
    await prisma.budgetPlan.update({ where: { id: planId }, data: { status: "CLOSED" } });

    await expect(ledger("EXPENDITURE", "1.00")).rejects.toThrow(/active budget plan/);
    await expect(ledger("ALLOCATION", "1.00")).rejects.toThrow(/closed to allocation/);
  });

  it("protects the plan ceiling and cancellation", async () => {
    await expect(
      prisma.budgetPlan.update({ where: { id: planId }, data: { totalAmount: "599.99" } }),
    ).rejects.toThrow(/below the allocated/);
    await ledger("EXPENDITURE", "1.00");
    await expect(
      prisma.budgetPlan.update({ where: { id: planId }, data: { status: "CANCELLED" } }),
    ).rejects.toThrow(/cannot be cancelled/);
  });
});

describe("workload integrity in the database", () => {
  const record = (over: Record<string, unknown> = {}) =>
    prisma.workloadRecord.create({
      data: {
        periodId: world.period,
        personnelId: world.staff.personnelId,
        itemId: world.teaching,
        departmentId: world.departmentA,
        activityDate: day("2026-02-01"),
        title: "อบรม",
        quantity: "2.00",
        categoryName: "ด้าน",
        groupName: "กลุ่ม",
        itemName: "รายการ",
        unitName: "ชั่วโมง",
        scorePerUnit: "2.50",
        totalScore: "5.00",
        ...over,
      },
    });

  const evidence = (recordId: string) =>
    prisma.workloadEvidence.create({
      data: {
        recordId,
        originalName: "a.pdf",
        storageKey: `k/${randomUUID()}`,
        mimeType: "application/pdf",
        sizeBytes: 1,
        sha256: "a".repeat(64),
        uploadedById: world.staff.userId,
      },
    });

  it("verifies the score formula", async () => {
    await expect(record({ totalScore: "50.00" })).rejects.toThrow(/workload_records_score/);
  });

  it("never lets a verified record change or any record disappear", async () => {
    const draft = await record();
    await expect(prisma.workloadRecord.delete({ where: { id: draft.id } })).rejects.toThrow(
      /immutable/,
    );
    const verified = await record({
      status: "VERIFIED",
      submissionRound: 1,
      submittedAt: new Date(),
      verifiedAt: new Date(),
    });

    await expect(
      prisma.workloadRecord.update({ where: { id: verified.id }, data: { title: "แก้" } }),
    ).rejects.toThrow(/immutable/);
  });

  it("keeps decisions immutable and refuses self-verification", async () => {
    const { id } = await record();
    const approval = await prisma.workloadApproval.create({
      data: {
        recordId: id,
        round: 1,
        submittedById: world.staff.userId,
        quantity: "2.00",
        totalScore: "5.00",
        evidenceCount: 0,
      },
    });
    const decide = (decidedById: string) =>
      prisma.workloadApproval.update({
        where: { id: approval.id },
        data: { status: "VERIFIED", decidedById, decidedAt: new Date() },
      });

    await expect(decide(world.staff.userId)).rejects.toThrow(/not_self/);
    await decide(world.head.userId);
    await expect(decide(world.deputy.userId)).rejects.toThrow(/immutable/);
    await expect(prisma.workloadApproval.delete({ where: { id: approval.id } })).rejects.toThrow(
      /immutable/,
    );
  });

  it("locks evidence while a record is under review", async () => {
    const { id } = await record();
    const file = await evidence(id);
    await expect(
      prisma.workloadEvidence.update({ where: { id: file.id }, data: { originalName: "b.pdf" } }),
    ).rejects.toThrow(/cannot be rewritten/);
    await expect(prisma.workloadEvidence.delete({ where: { id: file.id } })).rejects.toThrow(
      /never deleted/,
    );

    await prisma.workloadRecord.update({
      where: { id },
      data: { status: "SUBMITTED", submissionRound: 1, submittedAt: new Date() },
    });

    await expect(evidence(id)).rejects.toThrow(/locked/);
    await expect(
      prisma.workloadEvidence.update({
        where: { id: file.id },
        data: { deletedAt: new Date(), deletedById: world.staff.userId },
      }),
    ).rejects.toThrow(/locked/);
  });
});
