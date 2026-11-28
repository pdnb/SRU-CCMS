import type { DataScope, UserStatus } from "@/generated/prisma/enums";
import {
  normalizeEmail,
  normalizeIdentifier,
  normalizeUsername,
} from "@/modules/identity/auth-policy";
import { strongestScope } from "@/modules/identity/permissions";

/**
 * Resolved authorization snapshot for one authenticated user.
 * This object is the only thing authorization guards trust; it is always built
 * from database rows on the server, never from client-supplied claims.
 */
export interface AccessRole {
  code: string;
  name: string;
  scope: DataScope;
}

export interface UserAccess {
  id: string;
  username: string | null;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  sessionVersion: number;
  roles: AccessRole[];
  permissions: string[];
  /** Broadest data scope granted by any role assignment. */
  scope: DataScope;
}

/**
 * Minimal structural shape produced by a Prisma query that includes profile,
 * roles and role permissions. Declared structurally so this module stays pure
 * and easy to test without a database.
 */
export interface AccessUserRecord {
  id: string;
  username: string | null;
  email: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  sessionVersion: number;
  profile: { displayName: string; avatarUrl: string | null } | null;
  roles: Array<{
    scope: DataScope;
    role: {
      code: string;
      name: string;
      permissions: Array<{ permission: { code: string } }>;
    };
  }>;
}

export function displayNameOf(user: {
  username: string | null;
  email: string | null;
  profile: { displayName: string | null } | null;
}): string {
  const name = user.profile?.displayName?.trim();
  if (name) return name;
  if (user.username) return user.username;
  if (user.email) return user.email;
  return "ผู้ใช้งาน";
}

export function buildUserAccess(record: AccessUserRecord): UserAccess {
  const roles = record.roles.map((assignment) => ({
    code: assignment.role.code,
    name: assignment.role.name,
    scope: assignment.scope,
  }));

  const permissions = [
    ...new Set(
      record.roles.flatMap((assignment) =>
        assignment.role.permissions.map((entry) => entry.permission.code),
      ),
    ),
  ].sort();

  return {
    id: record.id,
    username: record.username,
    email: record.email,
    displayName: displayNameOf(record),
    avatarUrl: record.profile?.avatarUrl ?? null,
    status: record.status,
    mustChangePassword: record.mustChangePassword,
    sessionVersion: record.sessionVersion,
    roles,
    permissions,
    scope: strongestScope(record.roles.map((assignment) => assignment.scope)),
  };
}

export interface AccessTokenClaims {
  sub: string;
  username: string | null;
  email: string | null;
  displayName: string;
  roles: string[];
  permissions: string[];
  scope: DataScope;
  sessionVersion: number;
  mustChangePassword: boolean;
}

export function accessToTokenClaims(access: UserAccess): AccessTokenClaims {
  return {
    sub: access.id,
    username: access.username,
    email: access.email,
    displayName: access.displayName,
    roles: access.roles.map((role) => role.code),
    permissions: access.permissions,
    scope: access.scope,
    sessionVersion: access.sessionVersion,
    mustChangePassword: access.mustChangePassword,
  };
}

export interface GoogleProfileLike {
  sub?: string;
  email?: string | null;
  email_verified?: boolean | null;
  name?: string | null;
  picture?: string | null;
}

export interface NormalizedGoogleIdentity {
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  avatarUrl: string | null;
}

/**
 * Normalises the raw Google profile. `email_verified` is only trusted when it is
 * the boolean true — strings such as "true" are rejected.
 */
export function normalizeGoogleProfile(profile: GoogleProfileLike): NormalizedGoogleIdentity {
  const email = typeof profile.email === "string" ? normalizeEmail(profile.email) : null;

  return {
    providerAccountId: typeof profile.sub === "string" ? profile.sub : "",
    email: email && email.length > 0 ? email : null,
    emailVerified: profile.email_verified === true,
    displayName: typeof profile.name === "string" ? profile.name.trim() : null,
    avatarUrl: typeof profile.picture === "string" ? profile.picture : null,
  };
}

export function normalizeLoginIdentifier(value: string): string {
  return normalizeIdentifier(value);
}

export function normalizeUsernameInput(value: string): string {
  return normalizeUsername(value);
}
