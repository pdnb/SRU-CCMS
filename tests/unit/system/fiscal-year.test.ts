import { describe, expect, it } from "vitest";
import {
  fiscalYearLabel,
  fiscalYearRange,
  fiscalYearStartCalendarYear,
  isFiscalYearRangeValid,
} from "@/modules/system/fiscal-year";

describe("fiscal year helpers", () => {
  it("builds a Thai Buddhist label", () => {
    expect(fiscalYearLabel(2570)).toBe("ปีงบประมาณ พ.ศ. 2570");
  });

  it("maps BE year 2570 to 1 Oct 2026 – 30 Sep 2027", () => {
    const range = fiscalYearRange(2570);
    expect(range.startDate.toISOString().slice(0, 10)).toBe("2026-10-01");
    expect(range.endDate.toISOString().slice(0, 10)).toBe("2027-09-30");
  });

  it("computes the starting calendar year", () => {
    expect(fiscalYearStartCalendarYear(2570)).toBe(2026);
  });

  it("validates date ordering", () => {
    const range = fiscalYearRange(2570);
    expect(isFiscalYearRangeValid(range.startDate, range.endDate)).toBe(true);
    expect(isFiscalYearRangeValid(range.endDate, range.startDate)).toBe(false);
  });
});
