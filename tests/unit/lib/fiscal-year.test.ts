import { describe, expect, it } from "vitest";
import { getFiscalYear, getFiscalYearRangeUtc } from "@/lib/datetime/fiscal-year";

describe("getFiscalYear", () => {
  it("assigns 30 September 23:59 Bangkok to the ending fiscal year", () => {
    const fiscalYear = getFiscalYear(new Date("2025-09-30T16:59:59.999Z"));

    expect(fiscalYear.beYear).toBe(2568);
    expect(fiscalYear.label).toBe("ปีงบประมาณ พ.ศ. 2568");
  });

  it("starts the next fiscal year at 1 October 00:00 Bangkok", () => {
    const fiscalYear = getFiscalYear(new Date("2025-09-30T17:00:00.000Z"));

    expect(fiscalYear.beYear).toBe(2569);
    expect(fiscalYear.label).toBe("ปีงบประมาณ พ.ศ. 2569");
  });

  it("returns correct UTC boundaries for database range queries", () => {
    const range = getFiscalYearRangeUtc(new Date("2026-01-15T00:00:00.000Z"));

    expect(range.start.toISOString()).toBe("2025-09-30T17:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-09-30T16:59:59.999Z");
  });

  it("uses the Bangkok date even when the UTC date is still in the previous year", () => {
    // 31 Dec 2025 18:00 UTC = 1 Jan 2026 01:00 Bangkok → fiscal year 2569
    const fiscalYear = getFiscalYear(new Date("2025-12-31T18:00:00.000Z"));

    expect(fiscalYear.beYear).toBe(2569);
  });
});
