import { describe, expect, it } from "vitest";
import type { WorkContext, WorkGrant } from "@/modules/work-management/access";
import {
  canViewRecord,
  verifyBlockReason,
  type RecordShape,
} from "@/modules/personnel-workload/access";
import {
  activityDateProblem,
  computeScore,
  PERIOD_TRANSITIONS,
  RECORD_TRANSITIONS,
  recordCapabilities,
  summarizeRecords,
  type SummaryRecord,
} from "@/modules/personnel-workload/rules";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe("workload score", () => {
  it.each([
    ["3", "2.50", "7.50"],
    ["0.33", "0.50", "0.17"],
    ["1.15", "0.10", "0.12"],
    ["1000", "0", "0.00"],
  ])("%s × %s = %s (half up, 2 places)", (quantity, perUnit, expected) => {
    expect(computeScore(quantity, perUnit)).toBe(expected);
  });
});

describe("workload record lifecycle", () => {
  it("allows only the documented transitions", () => {
    expect(RECORD_TRANSITIONS).toEqual({
      DRAFT: ["SUBMITTED", "CANCELLED"],
      SUBMITTED: ["VERIFIED", "RETURNED", "REJECTED"],
      RETURNED: ["SUBMITTED", "CANCELLED"],
      VERIFIED: [],
      REJECTED: [],
      CANCELLED: [],
    });
  });

  it("only lets drafts and returned records be changed", () => {
    for (const status of ["DRAFT", "RETURNED"] as const) {
      expect(recordCapabilities(status)).toEqual({ editable: true, reviewable: false });
    }
    expect(recordCapabilities("SUBMITTED")).toEqual({ editable: false, reviewable: true });
    for (const status of ["VERIFIED", "REJECTED", "CANCELLED"] as const) {
      expect(recordCapabilities(status)).toEqual({ editable: false, reviewable: false });
    }
  });

  it("lets a closed period be reopened but never return to draft", () => {
    expect(PERIOD_TRANSITIONS).toEqual({ DRAFT: ["OPEN"], OPEN: ["CLOSED"], CLOSED: ["OPEN"] });
  });

  const period = { startDate: day("2026-01-01"), endDate: day("2026-03-31") };

  it.each([
    ["2026-01-01", null],
    ["2025-12-31", "OUTSIDE_PERIOD"],
    ["2026-04-01", "OUTSIDE_PERIOD"],
    ["2026-02-21", "IN_FUTURE"],
  ] as const)("activity on %s → %s", (value, expected) => {
    expect(activityDateProblem(day(value), period, day("2026-02-20"))).toBe(expected);
  });
});

const grant = (permissions: string[], scope: WorkGrant["scope"], roleCode = "TEST"): WorkGrant => ({
  roleCode,
  scope,
  permissions,
});

const context = (grants: WorkGrant[], extra: Partial<WorkContext> = {}): WorkContext => ({
  userId: "me",
  personnelId: "p-me",
  selfPersonnelId: "p-me",
  grants,
  departmentIds: ["dept-a"],
  teamIds: ["team-a"],
  ledTeamIds: [],
  ...extra,
});

const record: RecordShape = {
  personnelId: "p-other",
  departmentId: "dept-a",
  ownerTeamIds: ["team-a"],
};
const own: RecordShape = { ...record, personnelId: "p-me" };

const RECORD = "workload.records.record";
const READ = "workload.records.read";
const VERIFY = "workload.records.verify";

describe("who sees a workload record", () => {
  it("shows people their own records and nobody else's", () => {
    const staff = context([grant([RECORD], "ALL")]);

    expect(canViewRecord(staff, own)).toBe(true);
    // A broad role scope on the recording permission grants nothing over others.
    expect(canViewRecord(staff, record)).toBe(false);
  });

  it.each([
    ["ALL", {}, true],
    ["DEPARTMENT", {}, true],
    ["DEPARTMENT", { departmentIds: ["dept-b"] }, false],
    ["TEAM", { ledTeamIds: ["team-a"] }, true],
    // Being a team mate is not enough to read someone's evaluation.
    ["TEAM", { ledTeamIds: [] }, false],
    ["SELF", {}, false],
  ] as const)("read scope %s %o → %s", (scope, extra, expected) => {
    expect(canViewRecord(context([grant([READ], scope)], extra as object), record)).toBe(expected);
  });

  it("lets a verifier open what they may verify", () => {
    expect(canViewRecord(context([grant([VERIFY], "DEPARTMENT")]), record)).toBe(true);
  });

  it("shows nothing without any workload permission", () => {
    expect(canViewRecord(context([grant(["dashboard.view"], "ALL")]), own)).toBe(false);
  });
});

describe("who may verify a workload record", () => {
  it("accepts a supervisor whose scope covers the record", () => {
    expect(verifyBlockReason(context([grant([VERIFY], "DEPARTMENT")]), record, "them")).toBeNull();
    expect(
      verifyBlockReason(
        context([grant([VERIFY], "TEAM")], { ledTeamIds: ["team-a"] }),
        record,
        "them",
      ),
    ).toBeNull();
  });

  it("does not widen verification with an unrelated broad role", () => {
    const mixed = context([grant([VERIFY], "TEAM"), grant([READ], "ALL")], { ledTeamIds: [] });

    expect(verifyBlockReason(mixed, record, "them")).toBe("NOT_ELIGIBLE");
  });

  it("never lets people verify their own record", () => {
    const boss = context([grant([VERIFY], "ALL")]);

    expect(verifyBlockReason(boss, own, "me")).toBe("OWN_RECORD");
    expect(verifyBlockReason(boss, record, "me")).toBe("OWN_RECORD");
    // Still their own after their personnel record is deactivated.
    expect(verifyBlockReason({ ...boss, personnelId: null }, own, "them")).toBe("OWN_RECORD");
  });
});

describe("workload summary", () => {
  const row = (over: Partial<SummaryRecord>): SummaryRecord => ({
    status: "VERIFIED",
    categoryName: "บริการ",
    groupName: "สนับสนุน",
    itemName: "ให้บริการ",
    unitName: "ครั้ง",
    quantity: "1.00",
    totalScore: "1.00",
    ...over,
  });

  it("counts only verified work in the totals and reports pending work apart", () => {
    const summary = summarizeRecords([
      row({ quantity: "2.00", totalScore: "3.00" }),
      row({ quantity: "0.50", totalScore: "0.75" }),
      row({ status: "SUBMITTED", totalScore: "10.00" }),
      row({ status: "RETURNED", totalScore: "20.00" }),
      row({ status: "DRAFT", totalScore: "40.00" }),
      row({ status: "REJECTED", totalScore: "80.00" }),
      row({ status: "CANCELLED", totalScore: "160.00" }),
    ]);

    expect(summary).toMatchObject({
      verifiedCount: 2,
      verifiedScore: "3.75",
      pendingCount: 1,
      pendingScore: "10.00",
    });
    expect(summary.items).toEqual([
      {
        categoryName: "บริการ",
        groupName: "สนับสนุน",
        itemName: "ให้บริการ",
        unitName: "ครั้ง",
        count: 2,
        quantity: "2.50",
        score: "3.75",
      },
    ]);
    expect(summary.categories).toEqual([{ categoryName: "บริการ", score: "3.75" }]);
  });

  it("keeps items with the same name in different groups or units apart", () => {
    const summary = summarizeRecords([
      row({}),
      row({ groupName: "พัฒนา" }),
      row({ unitName: "ชั่วโมง" }),
    ]);

    expect(summary.items).toHaveLength(3);
    expect(summary.categories).toEqual([{ categoryName: "บริการ", score: "3.00" }]);
  });
});
