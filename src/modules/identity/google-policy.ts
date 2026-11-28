import { isEmailAllowed, normalizeEmail } from "@/modules/identity/auth-policy";

export interface GoogleIdentity {
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface GoogleAccessContext {
  /** Local user already linked to this exact Google account. */
  linkedUserId: string | null;
  linkedUserStatus: "ACTIVE" | "INACTIVE" | null;
  /** Local user matching the Google email, if any. */
  userByEmail: { id: string; status: "ACTIVE" | "INACTIVE" } | null;
  /** Whether `userByEmail` already has a Google identity attached. */
  userByEmailHasGoogleLink: boolean;
  autoProvision: boolean;
  allowedDomains: readonly string[];
  allowedEmails: readonly string[];
  deniedEmails: readonly string[];
}

export type GoogleAccessDecision =
  | { action: "login"; userId: string }
  | { action: "link"; userId: string }
  | { action: "provision" }
  | {
      action: "deny";
      reason:
        | "missing_email"
        | "unverified_email"
        | "email_not_allowed"
        | "inactive_user"
        | "linked_to_another_google_account"
        | "not_provisioned";
    };

/**
 * Decides how a verified Google identity maps to a local account.
 *
 * Safety rules:
 * - Never link based on an unverified email (account-takeover prevention).
 * - Never replace an existing Google link with a different Google subject.
 * - Auto-provisioning is opt-in; by default only pre-provisioned users may log in.
 */
export function decideGoogleAccess(
  identity: GoogleIdentity,
  context: GoogleAccessContext,
): GoogleAccessDecision {
  // An already-linked Google subject is trusted even if the provider email
  // changes, because the immutable subject is the account identity.
  if (context.linkedUserId) {
    if (context.linkedUserStatus !== "ACTIVE") {
      return { action: "deny", reason: "inactive_user" };
    }

    return { action: "login", userId: context.linkedUserId };
  }

  if (!identity.email) {
    return { action: "deny", reason: "missing_email" };
  }

  if (!identity.emailVerified) {
    return { action: "deny", reason: "unverified_email" };
  }

  const email = normalizeEmail(identity.email);

  if (
    !isEmailAllowed(email, {
      allowedDomains: context.allowedDomains,
      allowedEmails: context.allowedEmails,
      deniedEmails: context.deniedEmails,
    })
  ) {
    return { action: "deny", reason: "email_not_allowed" };
  }

  if (context.userByEmail) {
    if (context.userByEmail.status !== "ACTIVE") {
      return { action: "deny", reason: "inactive_user" };
    }

    if (context.userByEmailHasGoogleLink) {
      return { action: "deny", reason: "linked_to_another_google_account" };
    }

    return { action: "link", userId: context.userByEmail.id };
  }

  if (context.autoProvision) {
    return { action: "provision" };
  }

  return { action: "deny", reason: "not_provisioned" };
}

/** Failure messages shown to the login page; never reveal whether a user exists. */
export const GOOGLE_DENIAL_MESSAGES: Readonly<Record<string, string>> = {
  missing_email: "บัญชี Google ไม่มีอีเมลที่ยืนยันแล้ว",
  unverified_email: "อีเมลของบัญชี Google ยังไม่ได้รับการยืนยัน",
  email_not_allowed: "อีเมลนี้ไม่ได้รับอนุญาตให้เข้าใช้งานระบบ",
  inactive_user: "บัญชีผู้ใช้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ",
  linked_to_another_google_account: "บัญชีนี้ผูกกับบัญชี Google อื่นอยู่แล้ว",
  not_provisioned: "ไม่พบบัญชีผู้ใช้ในระบบ กรุณาติดต่อผู้ดูแลระบบเพื่อสร้างบัญชี",
};
