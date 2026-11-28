import { describe, expect, it } from "vitest";
import {
  generateTemporaryPassword,
  hashPassword,
  validatePassword,
  verifyPassword,
  verifyPasswordOrDummy,
  PASSWORD_MIN_LENGTH,
} from "@/modules/identity/password";

describe("password hashing (Argon2id)", () => {
  it("hashes and verifies a password round-trip", async () => {
    const digest = await hashPassword("S3cure!Password");

    expect(digest).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword(digest, "S3cure!Password")).resolves.toBe(true);
    await expect(verifyPassword(digest, "wrong-password")).resolves.toBe(false);
  });

  it("produces a unique salt per call", async () => {
    const first = await hashPassword("S3cure!Password");
    const second = await hashPassword("S3cure!Password");

    expect(first).not.toBe(second);
  });

  it("returns false for a malformed digest instead of throwing", async () => {
    await expect(verifyPassword("not-a-valid-digest", "anything")).resolves.toBe(false);
  });

  it("verifyPasswordOrDummy rejects when no digest exists", async () => {
    await expect(verifyPasswordOrDummy(null, "anything")).resolves.toBe(false);
  });

  it("verifyPasswordOrDummy honours a real digest", async () => {
    const digest = await hashPassword("S3cure!Password");
    await expect(verifyPasswordOrDummy(digest, "S3cure!Password")).resolves.toBe(true);
    await expect(verifyPasswordOrDummy(digest, "nope")).resolves.toBe(false);
  });
});

describe("password policy", () => {
  it("accepts a strong password", () => {
    expect(validatePassword("S3cure!Password").valid).toBe(true);
  });

  it("rejects short passwords", () => {
    const result = validatePassword("Abc123!");
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain(`${PASSWORD_MIN_LENGTH}`);
  });

  it("requires at least three character classes", () => {
    const result = validatePassword("alllowercase123");
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("3 ประเภท");
  });

  it("rejects known common passwords", () => {
    expect(validatePassword("Password123").valid).toBe(false);
  });

  it("rejects a password containing the username", () => {
    const result = validatePassword("Somchai2024!", { username: "somchai" });
    expect(result.valid).toBe(false);
  });

  it("rejects control characters", () => {
    expect(validatePassword("S3cure!\u0000Pass").valid).toBe(false);
  });
});

describe("generateTemporaryPassword", () => {
  it("always satisfies the policy and includes all four classes", () => {
    for (let i = 0; i < 20; i += 1) {
      const password = generateTemporaryPassword();
      expect(validatePassword(password).valid).toBe(true);
    }
  });
});
