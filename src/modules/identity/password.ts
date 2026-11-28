import { argon2id, hash as argon2Hash, verify as argon2Verify } from "argon2";

/**
 * Argon2id parameters aligned with the OWASP Password Storage Cheat Sheet
 * (19 MiB memory, 2 iterations, 1 lane) and a 32-byte digest.
 *
 * These values are part of the authentication contract: changing them requires
 * a rehash-on-login strategy (see `needsRehash` below).
 */
export const PASSWORD_HASH_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

/**
 * A valid Argon2id digest of a value nobody knows, used to keep the timing of
 * "unknown user" responses close to "wrong password" responses and therefore
 * reduce username enumeration through response timing.
 */
export const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$I7Vue80ysKB07mHHyn6Fww$QcQGzn6LDfEO77ApM5niMfZ0ZXrUJ2OPWj6qHiEiEi0";

export async function hashPassword(password: string): Promise<string> {
  return argon2Hash(password, PASSWORD_HASH_OPTIONS);
}

export async function verifyPassword(digest: string, password: string): Promise<boolean> {
  try {
    return await argon2Verify(digest, password);
  } catch {
    // Malformed or unsupported digest is never a valid credential.
    return false;
  }
}

/**
 * Constant-work verification for users that do not exist (or have no local
 * password). Always returns false after performing a real Argon2id verification.
 */
export async function verifyPasswordOrDummy(
  digest: string | null | undefined,
  password: string,
): Promise<boolean> {
  if (!digest) {
    await verifyPassword(DUMMY_PASSWORD_HASH, password);
    return false;
  }

  return verifyPassword(digest, password);
}

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "1234567890",
  "qwerty1234",
  "admin12345",
  "letmein123",
  "welcome123",
  "sruccms123",
]);

export interface PasswordPolicyContext {
  username?: string | null;
  email?: string | null;
  displayName?: string | null;
}

export interface PasswordPolicyResult {
  valid: boolean;
  errors: string[];
}

function characterClasses(password: string): number {
  let classes = 0;

  if (/[a-z]/.test(password)) classes += 1;
  if (/[A-Z]/.test(password)) classes += 1;
  if (/[0-9]/.test(password)) classes += 1;
  if (/[^A-Za-z0-9]/.test(password)) classes += 1;

  return classes;
}

/**
 * Password policy: 10–128 characters, at least three of four character
 * classes, no control characters, not a known common password, and not built
 * from the user's own identifiers.
 */
export function validatePassword(
  password: string,
  context: PasswordPolicyContext = {},
): PasswordPolicyResult {
  const errors: string[] = [];

  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.push(`รหัสผ่านต้องยาวอย่างน้อย ${PASSWORD_MIN_LENGTH} ตัวอักษร`);
  }

  if (password.length > PASSWORD_MAX_LENGTH) {
    errors.push(`รหัสผ่านต้องยาวไม่เกิน ${PASSWORD_MAX_LENGTH} ตัวอักษร`);
  }

  if (characterClasses(password) < 3) {
    errors.push("รหัสผ่านต้องมีตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ ตัวเลข หรืออักขระพิเศษ อย่างน้อย 3 ประเภท");
  }

  if (/[\u0000-\u001f\u007f]/.test(password)) {
    errors.push("รหัสผ่านต้องไม่มีอักขระควบคุม");
  }

  if (password.trim() !== password) {
    errors.push("รหัสผ่านต้องไม่ขึ้นต้นหรือลงท้ายด้วยช่องว่าง");
  }

  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    errors.push("รหัสผ่านนี้ถูกใช้งานบ่อยเกินไป กรุณาเลือกรหัสผ่านอื่น");
  }

  const lowerPassword = password.toLowerCase();
  const identifiers = [context.username, context.email?.split("@")[0], context.displayName]
    .filter((value): value is string => typeof value === "string" && value.trim().length >= 3)
    .map((value) => value.trim().toLowerCase());

  if (identifiers.some((identifier) => lowerPassword.includes(identifier))) {
    errors.push("รหัสผ่านต้องไม่ซ้ำหรือมีชื่อผู้ใช้/อีเมลอยู่ภายใน");
  }

  return { valid: errors.length === 0, errors };
}

/** Generates a cryptographically random temporary password that satisfies policy. */
export function generateTemporaryPassword(length = 16): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);

  let password = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");

  // Guarantee all four classes regardless of the random draw.
  if (!/[a-z]/.test(password)) password = `${password}a`;
  if (!/[A-Z]/.test(password)) password = `${password}A`;
  if (!/[0-9]/.test(password)) password = `${password}7`;
  if (!/[^A-Za-z0-9]/.test(password)) password = `${password}!`;

  return password.slice(0, PASSWORD_MAX_LENGTH);
}
