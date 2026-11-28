import { describe, expect, it } from "vitest";
import { DataScope } from "@/generated/prisma/enums";
import {
  buildUserAccess,
  displayNameOf,
  normalizeGoogleProfile,
  type AccessUserRecord,
} from "@/modules/identity/access";

function record(overrides: Partial<AccessUserRecord> = {}): AccessUserRecord {
  return {
    id: "u1",
    username: "somchai",
    email: "somchai@sru.ac.th",
    status: "ACTIVE",
    mustChangePassword: false,
    sessionVersion: 3,
    profile: { displayName: "สมชาย ใจดี", avatarUrl: null },
    roles: [
      {
        scope: DataScope.ALL,
        role: {
          code: "SUPER_ADMIN",
          name: "ผู้ดูแลระบบสูงสุด",
          permissions: [
            { permission: { code: "dashboard.view" } },
            { permission: { code: "system.users.read" } },
          ],
        },
      },
      {
        scope: DataScope.SELF,
        role: {
          code: "STAFF",
          name: "เจ้าหน้าที่",
          permissions: [{ permission: { code: "system.users.read" } }],
        },
      },
    ],
    ...overrides,
  };
}

describe("buildUserAccess", () => {
  it("collects unique roles and deduplicated permissions", () => {
    const access = buildUserAccess(record());

    expect(access.roles.map((role) => role.code)).toEqual(["SUPER_ADMIN", "STAFF"]);
    expect(access.permissions).toEqual(["dashboard.view", "system.users.read"]);
  });

  it("resolves the broadest scope across assignments", () => {
    expect(buildUserAccess(record()).scope).toBe(DataScope.ALL);
  });

  it("preserves sessionVersion for revocation checks", () => {
    expect(buildUserAccess(record()).sessionVersion).toBe(3);
  });
});

describe("displayNameOf", () => {
  it("prefers the profile display name", () => {
    expect(displayNameOf(record())).toBe("สมชาย ใจดี");
  });

  it("falls back to username then email", () => {
    expect(
      displayNameOf({ username: "somchai", email: "x@sru.ac.th", profile: { displayName: null } }),
    ).toBe("somchai");
  });
});

describe("normalizeGoogleProfile", () => {
  it("normalises and lowercases email", () => {
    const identity = normalizeGoogleProfile({
      sub: "sub",
      email: "Somchai@SRU.AC.TH",
      email_verified: true,
      name: "Somchai",
    });

    expect(identity.email).toBe("somchai@sru.ac.th");
    expect(identity.emailVerified).toBe(true);
  });

  it("only trusts a boolean email_verified", () => {
    const profile = { sub: "s", email: "x@sru.ac.th", email_verified: "true" };
    expect(
      normalizeGoogleProfile(profile as unknown as Parameters<typeof normalizeGoogleProfile>[0])
        .emailVerified,
    ).toBe(false);
  });

  it("handles a missing email", () => {
    expect(
      normalizeGoogleProfile({ sub: "s", email: null, email_verified: true }).email,
    ).toBeNull();
  });
});
