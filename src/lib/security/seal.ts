/**
 * Authenticated encryption for secrets that must pass through a store that
 * should not be able to read them (job payloads in Redis).
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const keyFrom = (secret: string): Buffer =>
  Buffer.from(hkdfSync("sha256", secret, "sru-ccms", "job-payload-v1", 32));

function requireSecret(secret: string | undefined): string {
  if (!secret) throw new Error("AUTH_SECRET is required to protect job payloads");
  return secret;
}

export function seal(value: unknown, secret = process.env.AUTH_SECRET): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(requireSecret(secret)), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** Throws when the payload was altered or sealed with another secret. */
export function unseal(sealed: string, secret = process.env.AUTH_SECRET): unknown {
  const data = Buffer.from(sealed, "base64url");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFrom(requireSecret(secret)),
    data.subarray(0, 12),
    { authTagLength: 16 },
  );
  decipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8"),
  );
}
