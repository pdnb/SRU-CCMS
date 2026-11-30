import { describe, expect, it } from "vitest";
import {
  isOccurrence,
  occurrenceState,
  occurrencesBetween,
  type RecurrenceRule,
} from "@/modules/calendar/recurrence";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const iso = (dates: Date[]) => dates.map((date) => date.toISOString().slice(0, 10));

const rule = (
  firstDueDate: string,
  intervalValue: number,
  intervalUnit: RecurrenceRule["intervalUnit"],
  endDate: string | null = null,
): RecurrenceRule => ({
  firstDueDate: day(firstDueDate),
  intervalValue,
  intervalUnit,
  endDate: endDate ? day(endDate) : null,
});

describe("occurrencesBetween", () => {
  it.each([
    [rule("2026-01-01", 10, "DAY"), ["2026-01-01", "2026-01-11", "2026-01-21", "2026-01-31"]],
    [rule("2026-01-05", 2, "WEEK"), ["2026-01-05", "2026-01-19"]],
    [rule("2025-07-15", 3, "MONTH"), ["2026-01-15"]],
    [rule("2024-01-20", 1, "YEAR"), ["2026-01-20"]],
  ])("lists the due dates of %o inside January 2026", (input, expected) => {
    expect(iso(occurrencesBetween(input, day("2026-01-01"), day("2026-01-31")))).toEqual(expected);
  });

  it("counts months from the first date so a short month does not shift later ones", () => {
    expect(
      iso(occurrencesBetween(rule("2026-01-31", 1, "MONTH"), day("2026-01-01"), day("2026-04-30"))),
    ).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("keeps a leap day anchor", () => {
    expect(
      iso(occurrencesBetween(rule("2024-02-29", 1, "YEAR"), day("2025-01-01"), day("2028-12-31"))),
    ).toEqual(["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
  });

  it("includes the end date and nothing after it", () => {
    expect(
      iso(
        occurrencesBetween(
          rule("2026-01-01", 1, "WEEK", "2026-01-15"),
          day("2026-01-01"),
          day("2026-12-31"),
        ),
      ),
    ).toEqual(["2026-01-01", "2026-01-08", "2026-01-15"]);
  });

  it("returns nothing for a window before the first date or an inverted window", () => {
    const monthly = rule("2026-06-01", 1, "MONTH");
    expect(occurrencesBetween(monthly, day("2026-01-01"), day("2026-05-31"))).toEqual([]);
    expect(occurrencesBetween(monthly, day("2026-12-31"), day("2026-01-01"))).toEqual([]);
  });

  it("rejects a non-positive interval instead of looping", () => {
    expect(() =>
      occurrencesBetween(rule("2026-01-01", 0, "DAY"), day("2026-01-01"), day("2026-01-02")),
    ).toThrow(RangeError);
  });
});

describe("isOccurrence", () => {
  const monthly = rule("2026-01-31", 1, "MONTH", "2026-03-31");

  it.each([
    ["2026-02-28", true],
    ["2026-03-31", true],
    ["2026-02-27", false],
    ["2025-12-31", false],
    ["2026-04-30", false],
  ])("says %s is %s", (date, expected) => {
    expect(isOccurrence(monthly, day(date))).toBe(expected);
  });
});

describe("occurrenceState", () => {
  const today = day("2026-03-15");

  it.each([
    ["2026-03-10", { status: "COMPLETED", completedOn: day("2026-03-10") }, "COMPLETED_ON_TIME"],
    ["2026-03-10", { status: "COMPLETED", completedOn: day("2026-03-11") }, "COMPLETED_LATE"],
    ["2026-03-10", { status: "SKIPPED", completedOn: null }, "SKIPPED"],
    ["2026-03-14", null, "OVERDUE"],
    ["2026-03-15", null, "DUE"],
    ["2026-04-14", null, "DUE"],
    ["2026-04-15", null, "UPCOMING"],
  ] as const)("due %s with %o is %s", (due, record, expected) => {
    expect(occurrenceState(day(due), record, today)).toBe(expected);
  });
});
