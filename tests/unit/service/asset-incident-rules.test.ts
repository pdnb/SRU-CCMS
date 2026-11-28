import { describe, expect, it } from "vitest";
import { AssetStatus, IncidentStatus } from "@/generated/prisma/enums";
import { canSetAssetStatus, statusAfterCustodyChange } from "@/modules/asset-management/rules";
import { canTransitionIncident } from "@/modules/infrastructure/incident-lifecycle";

describe("manual asset status changes", () => {
  it.each(Object.values(AssetStatus))("never moves %s into UNDER_MAINTENANCE", (from) => {
    expect(canSetAssetStatus(from, "UNDER_MAINTENANCE")).toBe(false);
  });

  it.each(Object.values(AssetStatus))("never revives a retired asset (→ %s)", (to) => {
    expect(canSetAssetStatus("RETIRED", to)).toBe(false);
  });

  it("does not let a manual change end maintenance", () => {
    expect(canSetAssetStatus("UNDER_MAINTENANCE", "IN_USE")).toBe(false);
  });

  it.each([
    ["IN_STOCK", "IN_USE"],
    ["IN_USE", "DAMAGED"],
    ["DAMAGED", "RETIRED"],
    ["IN_USE", "LOST"],
    ["LOST", "IN_STOCK"],
  ] as const)("allows %s → %s", (from, to) => {
    expect(canSetAssetStatus(from, to)).toBe(true);
  });

  it("rejects a change to the current status", () => {
    expect(canSetAssetStatus("IN_USE", "IN_USE")).toBe(false);
  });
});

describe("status after custody changes", () => {
  it.each([
    ["IN_STOCK", null, "p1", "IN_USE"],
    ["IN_USE", "p1", null, "IN_STOCK"],
    ["IN_USE", null, null, "IN_USE"],
    ["IN_USE", "p1", "p2", "IN_USE"],
    ["DAMAGED", null, "p1", "DAMAGED"],
    ["DAMAGED", "p1", null, "DAMAGED"],
  ] as const)("%s, holder %s → %s gives %s", (status, from, to, expected) => {
    expect(statusAfterCustodyChange(status, from, to)).toBe(expected);
  });
});

describe("incident lifecycle", () => {
  const ALLOWED: Record<IncidentStatus, IncidentStatus[]> = {
    OPEN: ["INVESTIGATING", "RESOLVED", "CANCELLED"],
    INVESTIGATING: ["RESOLVED", "CANCELLED"],
    RESOLVED: ["INVESTIGATING", "CLOSED"],
    CLOSED: [],
    CANCELLED: [],
  };

  it.each(
    Object.values(IncidentStatus).flatMap((from) =>
      Object.values(IncidentStatus).map((to) => [from, to] as const),
    ),
  )("%s → %s", (from, to) => {
    expect(canTransitionIncident(from, to)).toBe(ALLOWED[from].includes(to));
  });
});
