import { describe, expect, it } from "vitest";
import {
  assessKpi,
  isWarningValid,
  measure,
  resolveKpiValue,
  summarizeStatuses,
} from "@/modules/kpi/rules";

describe("measure", () => {
  it.each([
    [2, 3, "66.67"],
    [1, 8, "12.50"],
    [1, 800, "0.13"], // 0.125 rounds half up
    [5, 5, "100.00"],
    [0, 4, "0.00"],
  ])("computes the rate %i of %i as %s", (numerator, denominator, expected) => {
    expect(measure("RATE", numerator, denominator)).toBe(expected);
  });

  it("computes an average without multiplying by 100", () => {
    expect(measure("AVERAGE", 13, 3)).toBe("4.33");
  });

  it("reports a count as it is, including zero", () => {
    expect(measure("COUNT", 7, 0)).toBe("7.00");
    expect(measure("COUNT", 0, 0)).toBe("0.00");
  });

  it.each(["RATE", "AVERAGE"] as const)("has no %s when there is nothing to divide by", (kind) => {
    expect(measure(kind, 0, 0)).toBeNull();
  });
});

describe("assessKpi", () => {
  const higher = { direction: "HIGHER_IS_BETTER", targetValue: "80", warningValue: "70" } as const;
  const lower = { direction: "LOWER_IS_BETTER", targetValue: "4", warningValue: "6" } as const;

  it.each([
    ["80.00", "ACHIEVED", "100.00"],
    ["90.00", "ACHIEVED", "112.50"],
    ["79.99", "NEAR", "99.99"],
    ["70.00", "NEAR", "87.50"],
    ["69.99", "MISSED", "87.49"],
  ])("rates a higher-is-better result of %s as %s", (actual, status, percent) => {
    expect(assessKpi(higher, actual)).toEqual({ status, achievementPercent: percent });
  });

  it.each([
    ["4.00", "ACHIEVED", "100.00"],
    ["2.00", "ACHIEVED", "200.00"],
    ["4.01", "NEAR", "99.75"],
    ["6.00", "NEAR", "66.67"],
    ["6.01", "MISSED", "66.56"],
  ])("rates a lower-is-better result of %s as %s", (actual, status, percent) => {
    expect(assessKpi(lower, actual)).toEqual({ status, achievementPercent: percent });
  });

  it("has no near band without a warning value", () => {
    expect(assessKpi({ ...higher, warningValue: null }, "79.99").status).toBe("MISSED");
  });

  it("treats missing data as no data, never as zero", () => {
    expect(assessKpi(lower, null)).toEqual({ status: "NO_DATA", achievementPercent: null });
  });

  it("omits the percentage when it would divide by zero", () => {
    expect(assessKpi(lower, "0.00")).toEqual({ status: "ACHIEVED", achievementPercent: null });
    expect(assessKpi({ ...higher, targetValue: "0", warningValue: null }, "3")).toEqual({
      status: "ACHIEVED",
      achievementPercent: null,
    });
  });
});

describe("isWarningValid", () => {
  it.each([
    ["HIGHER_IS_BETTER", "80", "70", true],
    ["HIGHER_IS_BETTER", "80", "80", false],
    ["HIGHER_IS_BETTER", "80", "90", false],
    ["LOWER_IS_BETTER", "4", "6", true],
    ["LOWER_IS_BETTER", "4", "3", false],
    ["LOWER_IS_BETTER", "4", null, true],
  ] as const)("%s target %s warning %s → %s", (direction, target, warning, expected) => {
    expect(isWarningValid(direction, target, warning)).toBe(expected);
  });
});

describe("resolveKpiValue", () => {
  const live = { value: "75.00", numerator: 3, denominator: 4 };
  const stored = (status: "DRAFT" | "CONFIRMED") => ({
    status,
    actualValue: "50.00",
    numerator: 1,
    denominator: 2,
  });

  it("keeps a confirmed value even when the source data has moved on", () => {
    expect(resolveKpiValue("TASK_ON_TIME_RATE", stored("CONFIRMED"), live)).toEqual({
      value: "50.00",
      numerator: 1,
      denominator: 2,
      basis: "CONFIRMED",
    });
  });

  it("ignores a draft for an automatic source and uses the live figure", () => {
    expect(resolveKpiValue("TASK_ON_TIME_RATE", stored("DRAFT"), live)).toEqual({
      ...live,
      basis: "LIVE",
    });
  });

  it("uses the recorded draft for a manual source", () => {
    expect(resolveKpiValue("MANUAL", stored("DRAFT"), null)).toMatchObject({
      value: "50.00",
      basis: "DRAFT",
    });
  });

  it("has nothing when a manual KPI has no record", () => {
    expect(resolveKpiValue("MANUAL", null, null)).toEqual({
      value: null,
      numerator: null,
      denominator: null,
      basis: "NONE",
    });
  });

  it("marks an automatic KPI with nothing to measure as none", () => {
    expect(
      resolveKpiValue("TASK_ON_TIME_RATE", null, { value: null, numerator: 0, denominator: 0 }),
    ).toMatchObject({ value: null, basis: "NONE" });
  });
});

describe("summarizeStatuses", () => {
  it("counts every status and always lists all four", () => {
    expect(summarizeStatuses(["ACHIEVED", "ACHIEVED", "MISSED"])).toEqual({
      total: 3,
      ACHIEVED: 2,
      NEAR: 0,
      MISSED: 1,
      NO_DATA: 0,
    });
  });
});
