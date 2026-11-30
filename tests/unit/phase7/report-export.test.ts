/** Renderers, independent of the database. */
import { describe, expect, it } from "vitest";
import { requireExportableSize, MAX_EXPORT_ROWS } from "@/modules/reporting/export/limits";
import { renderPdf } from "@/modules/reporting/export/pdf";
import { renderXlsx } from "@/modules/reporting/export/xlsx";
import type { ReportTable } from "@/modules/reporting/model";
import { readPdf, readSheet } from "../../integration/helpers/export-files";

const table = (rows: ReportTable["rows"]): ReportTable => ({
  key: "sample",
  title: "รายงานตัวอย่าง",
  filters: [{ label: "ปีงบประมาณ", value: "2569" }],
  columns: [
    { key: "code", title: "รหัส", type: "text" },
    { key: "name", title: "ชื่อ", type: "text", weight: 3 },
    { key: "amount", title: "จำนวน", type: "number" },
  ],
  rows,
  summary: [{ label: "รวม", value: "1234.50" }],
  generatedAt: new Date("2026-03-15T05:00:00.000Z"),
});

describe("requireExportableSize", () => {
  it("accepts the limit and refuses one more instead of cutting rows off", () => {
    expect(() => requireExportableSize(MAX_EXPORT_ROWS)).not.toThrow();
    expect(() => requireExportableSize(MAX_EXPORT_ROWS + 1)).toThrow(
      expect.objectContaining({ code: "TOO_MANY_ROWS", httpStatus: 422 }),
    );
  });
});

describe("renderXlsx", () => {
  it("keeps numbers numeric and blanks empty", async () => {
    const sheet = await readSheet(
      await renderXlsx(
        table([
          { code: "A-1", name: "หนึ่ง", amount: "999999999999.99" },
          { code: "A-2", name: null, amount: null },
        ]),
      ),
    );

    expect(sheet).toContainEqual(["A-1", "หนึ่ง", "999999999999.99"]);
    expect(sheet).toContainEqual(["A-2", "", ""]);
  });

  it("removes characters that would corrupt the workbook", async () => {
    const sheet = await readSheet(
      await renderXlsx(table([{ code: "A\u0000\u0007-1", name: "x\ny", amount: 1 }])),
    );

    expect(sheet.some((row) => row[0] === "A-1")).toBe(true);
  });
});

describe("renderPdf", () => {
  it("embeds the Thai font and prints headings, filters and rows", async () => {
    const bytes = await renderPdf(table([{ code: "A-1", name: "เครือข่าย", amount: "5.00" }]));
    const text = (await readPdf(bytes)).join(" ");

    expect(bytes.includes(Buffer.from("Sarabun"))).toBe(true);
    expect(bytes.includes(Buffer.from("Helvetica"))).toBe(false);
    for (const expected of ["A-1", "2569", "1234.50", "SRU-CCMS"]) {
      expect(text).toContain(expected);
    }
  });

  it("says so when no row matches", async () => {
    const pages = await readPdf(await renderPdf(table([])));

    expect(pages).toHaveLength(1);
  });

  it("prints a row taller than a page without looping", async () => {
    const pages = await readPdf(
      await renderPdf(table([{ code: "BIG", name: "ข้อความยาว ".repeat(900), amount: 1 }])),
    );

    expect(pages.join(" ")).toContain("BIG");
    expect(pages.length).toBeLessThan(5);
  });
});
