import { describe, expect, it } from "vitest";
import {
  dueDates,
  rescheduleDue,
  resumedResolutionDue,
  selectPolicy,
  slaElapsedPercent,
  slaState,
} from "@/modules/helpdesk/sla";

const at = (time: string) => new Date(`2026-11-02T${time}:00.000Z`);

describe("selectPolicy", () => {
  const policies = [
    { id: "g-high", priority: "HIGH" as const, categoryId: null, isActive: true },
    { id: "c-high", priority: "HIGH" as const, categoryId: "net", isActive: true },
    { id: "c-low", priority: "LOW" as const, categoryId: "net", isActive: false },
    { id: "g-low", priority: "LOW" as const, categoryId: null, isActive: true },
  ];

  it.each([
    ["HIGH", "net", "c-high"],
    ["HIGH", "hw", "g-high"],
    ["LOW", "net", "g-low"],
    ["URGENT", "net", undefined],
  ] as const)("%s in %s selects %s", (priority, category, expected) => {
    expect(selectPolicy(policies, priority, category)?.id).toBe(expected);
  });
});

describe("dueDates", () => {
  it("counts calendar minutes from creation", () => {
    expect(dueDates(at("08:00"), { responseMinutes: 30, resolutionMinutes: 240 })).toEqual({
      responseDueAt: at("08:30"),
      resolutionDueAt: at("12:00"),
    });
  });

  it("has no deadline without a policy", () => {
    expect(dueDates(at("08:00"), undefined)).toEqual({
      responseDueAt: null,
      resolutionDueAt: null,
    });
  });
});

describe("resumedResolutionDue", () => {
  it("shifts the deadline by the time spent waiting", () => {
    expect(resumedResolutionDue(at("12:00"), at("10:00"), at("13:00"))).toEqual(at("15:00"));
  });

  it("does not rescue a ticket that was already late when it started waiting", () => {
    expect(resumedResolutionDue(at("12:00"), at("12:01"), at("18:00"))).toEqual(at("12:00"));
  });

  it("keeps no deadline as no deadline", () => {
    expect(resumedResolutionDue(null, at("10:00"), at("13:00"))).toBeNull();
  });
});

describe("rescheduleDue", () => {
  it("takes the new deadline while the old one is still ahead", () => {
    expect(rescheduleDue(at("12:00"), at("16:00"), at("11:00"), null)).toEqual(at("16:00"));
  });

  it("keeps a deadline that has already been missed", () => {
    expect(rescheduleDue(at("12:00"), at("16:00"), at("12:30"), null)).toEqual(at("12:00"));
  });

  it("keeps the deadline that a finished milestone was judged against", () => {
    expect(rescheduleDue(at("12:00"), at("09:00"), at("11:00"), at("10:00"))).toEqual(at("12:00"));
  });

  it("applies a policy to a ticket that had none", () => {
    expect(rescheduleDue(null, at("16:00"), at("11:00"), null)).toEqual(at("16:00"));
  });
});

describe("slaState", () => {
  it.each([
    ["no deadline", { due: null, doneAt: null, now: "10:00" }, "NONE"],
    ["done in time", { due: "12:00", doneAt: "12:00", now: "18:00" }, "MET"],
    ["done late", { due: "12:00", doneAt: "12:01", now: "18:00" }, "BREACHED"],
    ["still open", { due: "12:00", doneAt: null, now: "11:59" }, "PENDING"],
    ["overdue", { due: "12:00", doneAt: null, now: "12:01" }, "BREACHED"],
    ["paused in time", { due: "12:00", doneAt: null, now: "18:00", pausedAt: "11:00" }, "PAUSED"],
    ["paused late", { due: "12:00", doneAt: null, now: "18:00", pausedAt: "12:30" }, "BREACHED"],
  ] as const)("%s", (_name, input, expected) => {
    expect(
      slaState({
        due: input.due ? at(input.due) : null,
        doneAt: input.doneAt ? at(input.doneAt) : null,
        pausedAt: "pausedAt" in input ? at(input.pausedAt) : null,
        now: at(input.now),
      }),
    ).toBe(expected);
  });
});

describe("slaElapsedPercent", () => {
  const start = at("08:00");
  const open = { start, due: at("12:00"), doneAt: null };

  it.each([
    ["just filed", { ...open, now: start }, 0],
    ["halfway", { ...open, now: at("10:00") }, 50],
    ["a minute left", { ...open, now: at("11:59") }, 99],
    ["at the deadline", { ...open, now: at("12:00") }, 100],
    ["long overdue", { ...open, now: at("20:00") }, 100],
    ["done early", { ...open, doneAt: at("09:00"), now: at("20:00") }, 25],
    ["waiting", { ...open, pausedAt: at("11:00"), now: at("20:00") }, 75],
    ["a clock behind the server's", { ...open, now: at("07:00") }, 0],
    ["a deadline that has passed at filing", { ...open, due: start, now: start }, 100],
  ])("%s", (_name, input, expected) => {
    expect(slaElapsedPercent(input)).toBe(expected);
  });

  it("has no share without a deadline", () => {
    expect(slaElapsedPercent({ ...open, due: null, now: at("10:00") })).toBeNull();
  });
});
