import { describe, expect, it } from "vitest";
import {
  applyFailedLoginAttempt,
  isEmailAllowed,
  isLockActive,
  normalizeIdentifier,
  remainingLockSeconds,
  safeCallbackUrl,
} from "@/modules/identity/auth-policy";

describe("applyFailedLoginAttempt", () => {
  it("increments attempts without locking below the threshold", () => {
    const state = applyFailedLoginAttempt({ failedLoginAttempts: 3 });
    expect(state.failedLoginAttempts).toBe(4);
    expect(state.lockedUntil).toBeNull();
  });

  it("locks the account once the threshold is reached", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const state = applyFailedLoginAttempt({ failedLoginAttempts: 4 }, now);

    expect(state.failedLoginAttempts).toBe(5);
    expect(state.lockedUntil).not.toBeNull();
    expect(state.lockedUntil!.getTime()).toBe(now.getTime() + 15 * 60_000);
  });
});

describe("isLockActive / remainingLockSeconds", () => {
  it("reports an active future lock", () => {
    const future = new Date(Date.now() + 60_000);
    expect(isLockActive(future)).toBe(true);
    expect(remainingLockSeconds(future)).toBeGreaterThan(0);
  });

  it("reports an expired lock as inactive", () => {
    expect(isLockActive(new Date(Date.now() - 1000))).toBe(false);
    expect(remainingLockSeconds(new Date(Date.now() - 1000))).toBe(0);
  });

  it("treats null as unlocked", () => {
    expect(isLockActive(null)).toBe(false);
  });
});

describe("isEmailAllowed", () => {
  it("allows an exact allowlisted email", () => {
    expect(
      isEmailAllowed("director@gmail.com", {
        allowedDomains: ["sru.ac.th"],
        allowedEmails: ["director@gmail.com"],
      }),
    ).toBe(true);
  });

  it("allows a matching domain and subdomain", () => {
    expect(isEmailAllowed("somchai@sru.ac.th", { allowedDomains: ["sru.ac.th"] })).toBe(true);
    expect(isEmailAllowed("somchai@student.sru.ac.th", { allowedDomains: ["sru.ac.th"] })).toBe(
      true,
    );
  });

  it("rejects a non-matching domain", () => {
    expect(isEmailAllowed("x@gmail.com", { allowedDomains: ["sru.ac.th"] })).toBe(false);
  });

  it("deny list always wins", () => {
    expect(
      isEmailAllowed("bad@sru.ac.th", {
        allowedDomains: ["sru.ac.th"],
        deniedEmails: ["bad@sru.ac.th"],
      }),
    ).toBe(false);
  });

  it("rejects an empty domain list unless explicitly allowlisted", () => {
    expect(isEmailAllowed("x@sru.ac.th", { allowedDomains: [] })).toBe(false);
  });
});

describe("normalizeIdentifier", () => {
  it("lowercases and trims", () => {
    expect(normalizeIdentifier("  Somchai@SRU.AC.TH ")).toBe("somchai@sru.ac.th");
    expect(normalizeIdentifier("  Admin ")).toBe("admin");
  });
});

describe("safeCallbackUrl", () => {
  it("accepts a same-origin relative path", () => {
    expect(safeCallbackUrl("/system/users")).toBe("/system/users");
  });

  it("rejects protocol-relative URLs", () => {
    expect(safeCallbackUrl("//evil.example")).toBe("/dashboard");
  });

  it("rejects absolute external URLs", () => {
    expect(safeCallbackUrl("https://evil.example")).toBe("/dashboard");
  });

  it("rejects control characters", () => {
    expect(safeCallbackUrl("/a\u0000b")).toBe("/dashboard");
  });

  it("falls back for empty input", () => {
    expect(safeCallbackUrl("")).toBe("/dashboard");
  });
});
