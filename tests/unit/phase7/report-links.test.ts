import { describe, expect, it } from "vitest";
import { exportHref } from "@/modules/reporting/links";
import { parseReportFilters } from "@/modules/reporting/schemas";

const year = "01902f2a-0000-7000-8000-000000000001";
const unit = "01902f2a-0000-7000-8000-000000000002";

describe("exportHref", () => {
  it.each([
    { fiscalYearId: year },
    { fiscalYearId: year, departmentId: unit, status: "COMPLETED", sort: "dueDate", order: "desc" },
    { fiscalYearId: year, periodId: unit },
  ])("hands the export route the filters the screen used: %o", (input) => {
    const filters = parseReportFilters(input);

    const url = new URL(exportHref("tasks", "pdf", filters), "http://internal");
    const { format, ...query } = Object.fromEntries(url.searchParams);

    expect(url.pathname).toBe("/api/reports/tasks/export");
    expect(format).toBe("pdf");
    expect(parseReportFilters(query)).toEqual(filters);
  });

  it("ignores screen-only parameters such as the page number", () => {
    const filters = parseReportFilters({ fiscalYearId: year, page: "3" });

    expect(exportHref("tasks", "xlsx", filters)).not.toContain("page=");
  });
});
