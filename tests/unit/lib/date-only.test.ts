import { describe, expect, it } from "vitest";
import { todayInBangkok } from "@/lib/datetime/date-only";

describe("todayInBangkok", () => {
  it("is already tomorrow in Bangkok after 17:00 UTC", () => {
    expect(todayInBangkok(new Date("2026-11-26T18:00:00Z")).toISOString()).toBe(
      "2026-11-27T00:00:00.000Z",
    );
  });

  it("stays on the same date before 17:00 UTC", () => {
    expect(todayInBangkok(new Date("2026-11-26T16:59:59Z")).toISOString()).toBe(
      "2026-11-26T00:00:00.000Z",
    );
  });
});
