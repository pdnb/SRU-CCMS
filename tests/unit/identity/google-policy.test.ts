import { describe, expect, it } from "vitest";
import {
  decideGoogleAccess,
  type GoogleAccessContext,
  type GoogleIdentity,
} from "@/modules/identity/google-policy";

const verifiedIdentity: GoogleIdentity = {
  providerAccountId: "google-sub-123",
  email: "somchai@sru.ac.th",
  emailVerified: true,
  displayName: "Somchai",
  avatarUrl: null,
};

function context(overrides: Partial<GoogleAccessContext> = {}): GoogleAccessContext {
  return {
    linkedUserId: null,
    linkedUserStatus: null,
    userByEmail: null,
    userByEmailHasGoogleLink: false,
    autoProvision: false,
    allowedDomains: ["sru.ac.th"],
    allowedEmails: [],
    deniedEmails: [],
    ...overrides,
  };
}

describe("decideGoogleAccess", () => {
  it("logs in an already-linked account", () => {
    const decision = decideGoogleAccess(
      verifiedIdentity,
      context({ linkedUserId: "u1", linkedUserStatus: "ACTIVE" }),
    );
    expect(decision).toEqual({ action: "login", userId: "u1" });
  });

  it("denies an inactive linked account", () => {
    const decision = decideGoogleAccess(
      verifiedIdentity,
      context({ linkedUserId: "u1", linkedUserStatus: "INACTIVE" }),
    );
    expect(decision).toEqual({ action: "deny", reason: "inactive_user" });
  });

  it("denies a missing email", () => {
    const decision = decideGoogleAccess({ ...verifiedIdentity, email: null }, context());
    expect(decision).toEqual({ action: "deny", reason: "missing_email" });
  });

  it("denies an unverified email (account-takeover prevention)", () => {
    const decision = decideGoogleAccess(
      { ...verifiedIdentity, emailVerified: false },
      context({ userByEmail: { id: "u1", status: "ACTIVE" } }),
    );
    expect(decision).toEqual({ action: "deny", reason: "unverified_email" });
  });

  it("denies an email outside allowed domains", () => {
    const decision = decideGoogleAccess({ ...verifiedIdentity, email: "x@gmail.com" }, context());
    expect(decision).toEqual({ action: "deny", reason: "email_not_allowed" });
  });

  it("links to an existing active local user with no Google link", () => {
    const decision = decideGoogleAccess(
      verifiedIdentity,
      context({ userByEmail: { id: "u1", status: "ACTIVE" }, userByEmailHasGoogleLink: false }),
    );
    expect(decision).toEqual({ action: "link", userId: "u1" });
  });

  it("refuses to link when the user already has a different Google account", () => {
    const decision = decideGoogleAccess(
      verifiedIdentity,
      context({ userByEmail: { id: "u1", status: "ACTIVE" }, userByEmailHasGoogleLink: true }),
    );
    expect(decision).toEqual({ action: "deny", reason: "linked_to_another_google_account" });
  });

  it("denies provisioning when auto-provision is off", () => {
    const decision = decideGoogleAccess(verifiedIdentity, context({ autoProvision: false }));
    expect(decision).toEqual({ action: "deny", reason: "not_provisioned" });
  });

  it("provisions a new account when auto-provision is on", () => {
    const decision = decideGoogleAccess(verifiedIdentity, context({ autoProvision: true }));
    expect(decision).toEqual({ action: "provision" });
  });
});
