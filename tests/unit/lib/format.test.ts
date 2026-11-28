import { describe, expect, it } from "vitest";
import { formatThaiDate, formatThaiDateTime } from "@/lib/datetime/format";

describe("Thai date formatting", () => {
  it("renders the Buddhist Era year in the Bangkok time zone", () => {
    // 1 Oct 2025 00:00 Bangkok = 30 Sep 2025 17:00 UTC
    const text = formatThaiDate("2025-09-30T17:00:00.000Z");

    expect(text).toContain("2568");
  });

  it("formats date and time without throwing on ISO timestamps", () => {
    const text = formatThaiDateTime("2026-11-27T02:30:00.000Z");

    expect(text.length).toBeGreaterThan(0);
    expect(text).toContain("2569");
  });
});
