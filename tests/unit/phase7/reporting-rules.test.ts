import { describe, expect, it } from "vitest";
import { fiscalWindow, monthWindow } from "@/modules/reporting/period";
import { wrapText } from "@/modules/reporting/export/text-wrap";
import { sortReportRows, type ReportColumn } from "@/modules/reporting/model";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe("fiscalWindow", () => {
  const window = fiscalWindow({ startDate: day("2025-10-01"), endDate: day("2026-09-30") });

  it("keeps calendar dates for DATE columns", () => {
    expect(window.dates).toEqual({ gte: day("2025-10-01"), lte: day("2026-09-30") });
  });

  it("cuts timestamps at midnight in Bangkok, including the whole last day", () => {
    expect(window.instants.gte.toISOString()).toBe("2025-09-30T17:00:00.000Z");
    expect(window.instants.lt.toISOString()).toBe("2026-09-30T17:00:00.000Z");
  });
});

describe("monthWindow", () => {
  it("covers the whole month", () => {
    const window = monthWindow("2026-02");
    expect(window.dates).toEqual({ gte: day("2026-02-01"), lte: day("2026-02-28") });
    expect(window.instants.gte.toISOString()).toBe("2026-01-31T17:00:00.000Z");
    expect(window.instants.lt.toISOString()).toBe("2026-02-28T17:00:00.000Z");
  });

  it.each(["2026-13", "2026-1", "abc", "1899-01", ""])("rejects %j", (input) => {
    expect(() => monthWindow(input)).toThrow(RangeError);
  });
});

describe("sortReportRows", () => {
  const columns: ReportColumn[] = [
    { key: "name", title: "ชื่อ", type: "text" },
    { key: "amount", title: "จำนวน", type: "number" },
  ];
  const rows = [
    { name: "ข", amount: "9.00" },
    { name: "ก", amount: "100.00" },
    { name: "ค", amount: null },
  ];

  it("sorts numbers by value, not by text, with blanks last", () => {
    expect(
      sortReportRows(rows, columns, { sort: "amount", order: "asc" }).map((row) => row.amount),
    ).toEqual(["9.00", "100.00", null]);
    expect(
      sortReportRows(rows, columns, { sort: "amount", order: "desc" }).map((row) => row.amount),
    ).toEqual(["100.00", "9.00", null]);
  });

  it("sorts text with Thai collation", () => {
    expect(
      sortReportRows(rows, columns, { sort: "name", order: "asc" }).map((row) => row.name),
    ).toEqual(["ก", "ข", "ค"]);
  });

  it("keeps the builder's order for an unknown column", () => {
    expect(sortReportRows(rows, columns, { sort: "password", order: "asc" })).toEqual(rows);
  });
});

describe("wrapText", () => {
  // One unit per code point keeps the expectations readable.
  const width = (text: string) => [...text].length;

  it("returns short text on one line", () => {
    expect(wrapText("งานด่วน", 20, width)).toEqual(["งานด่วน"]);
  });

  it("breaks Thai text between words although it has no spaces", () => {
    const text = "ติดตั้งระบบเครือข่ายคอมพิวเตอร์ภายในห้องปฏิบัติการ";
    const lines = wrapText(text, 16, width);

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe(text);
    for (const line of lines) expect(width(line)).toBeLessThanOrEqual(16);
    const words = new Set(
      [...new Intl.Segmenter("th", { granularity: "word" }).segment(text)].map((s) => s.index),
    );
    let offset = 0;
    for (const line of lines.slice(0, -1)) {
      offset += line.length;
      expect(words.has(offset)).toBe(true);
    }
  });

  it("splits a word that is wider than the column without cutting a Thai cluster", () => {
    const lines = wrapText("ABCDEFGHIJ", 4, width);
    expect(lines).toEqual(["ABCD", "EFGH", "IJ"]);
    for (const line of wrapText("กิ".repeat(5), 3, width)) {
      expect(line).not.toMatch(/^\p{Mn}/u);
    }
  });

  it("honours explicit line breaks and never returns an empty list", () => {
    expect(wrapText("a\nb", 10, width)).toEqual(["a", "b"]);
    expect(wrapText("", 10, width)).toEqual([""]);
  });
});
