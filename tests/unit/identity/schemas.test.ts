import { describe, expect, it } from "vitest";
import {
  assignRolesSchema,
  changePasswordSchema,
  createRoleSchema,
  createUserSchema,
  loginCredentialsSchema,
  resetPasswordSchema,
  usernameSchema,
} from "@/modules/identity/schemas";

describe("usernameSchema", () => {
  it("accepts a valid lowercase username", () => {
    expect(usernameSchema.safeParse("somchai_2024").success).toBe(true);
  });

  it("lowercases input", () => {
    expect(usernameSchema.parse("Somchai")).toBe("somchai");
  });

  it("rejects uppercase-only or invalid characters", () => {
    expect(usernameSchema.safeParse("Som Chai").success).toBe(false);
    expect(usernameSchema.safeParse("ab").success).toBe(false);
  });
});

describe("loginCredentialsSchema", () => {
  it("requires both fields", () => {
    expect(loginCredentialsSchema.safeParse({ username: "admin" }).success).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  it("rejects mismatched confirmation", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "old",
      newPassword: "NewPassw0rd!",
      confirmPassword: "Different!1",
    });

    expect(result.success).toBe(false);
  });
});

describe("resetPasswordSchema", () => {
  it("requires a token and matching passwords", () => {
    const result = resetPasswordSchema.safeParse({
      token: "short",
      newPassword: "NewPassw0rd!",
      confirmPassword: "NewPassw0rd!",
    });

    expect(result.success).toBe(false);
  });
});

describe("createUserSchema", () => {
  it("parses a valid payload and normalises username/email", () => {
    const result = createUserSchema.safeParse({
      username: "Somchai",
      email: "Somchai@SRU.AC.TH",
      displayName: "สมชาย",
      password: "TempPassw0rd!",
      roleIds: ["123e4567-e89b-12d3-a456-426614174000"],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.username).toBe("somchai");
      expect(result.data.email).toBe("somchai@sru.ac.th");
      // The schema leaves the default to the service layer (createUser defaults
      // to requiring a password change), so the parsed field stays undefined.
      expect(result.data.mustChangePassword).toBeUndefined();
    }
  });

  it("rejects a weak password", () => {
    const result = createUserSchema.safeParse({
      username: "somchai",
      displayName: "สมชาย",
      password: "short",
      roleIds: ["123e4567-e89b-12d3-a456-426614174000"],
    });

    expect(result.success).toBe(false);
  });
});

describe("createRoleSchema", () => {
  it("uppercases the code", () => {
    expect(createRoleSchema.parse({ code: "it_officer", name: "เจ้าหน้าที่ไอที" }).code).toBe(
      "IT_OFFICER",
    );
  });

  it("rejects codes with invalid characters", () => {
    expect(createRoleSchema.safeParse({ code: "bad role", name: "x" }).success).toBe(false);
  });
});

describe("assignRolesSchema", () => {
  it("accepts scoped assignments", () => {
    const result = assignRolesSchema.safeParse({
      userId: "123e4567-e89b-12d3-a456-426614174000",
      assignments: [{ roleId: "123e4567-e89b-12d3-a456-426614174001", scope: "DEPARTMENT" }],
    });

    expect(result.success).toBe(true);
  });

  it("rejects invalid scopes", () => {
    const result = assignRolesSchema.safeParse({
      userId: "123e4567-e89b-12d3-a456-426614174000",
      assignments: [{ roleId: "123e4567-e89b-12d3-a456-426614174001", scope: "GALAXY" }],
    });

    expect(result.success).toBe(false);
  });
});
