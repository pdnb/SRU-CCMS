import { describe, expect, it } from "vitest";
import { TicketStatus } from "@/generated/prisma/enums";
import { canTransitionTicket, isTicketClosed } from "@/modules/helpdesk/ticket-lifecycle";

const ALLOWED: Record<TicketStatus, TicketStatus[]> = {
  NEW: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["WAITING", "RESOLVED", "CANCELLED"],
  WAITING: ["IN_PROGRESS", "CANCELLED"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: [],
  CANCELLED: [],
};

describe("ticket lifecycle", () => {
  const pairs = Object.values(TicketStatus).flatMap((from) =>
    Object.values(TicketStatus).map((to) => [from, to] as const),
  );

  it.each(pairs)("%s → %s", (from, to) => {
    expect(canTransitionTicket(from, to)).toBe(ALLOWED[from].includes(to));
  });

  it("treats only CLOSED and CANCELLED as finished", () => {
    expect(Object.values(TicketStatus).filter(isTicketClosed)).toEqual(["CLOSED", "CANCELLED"]);
  });
});
