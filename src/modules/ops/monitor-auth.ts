/** The static token of the uptime monitor. It grants the status report only. */
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/errors/app-error";
import { getClientIpFromHeaders } from "@/lib/http/request";
import { consumeRateLimit, hashRateLimitSubject } from "@/lib/security/rate-limit";

const MIN_TOKEN_LENGTH = 32;
const LIMIT = { requests: 60, windowSeconds: 60 };

const digest = (value: string) => createHash("sha256").update(value).digest();

export async function requireMonitorToken(request: Request): Promise<void> {
  const expected = process.env.MONITORING_TOKEN?.trim() ?? "";
  // Without a usable token the endpoint does not exist.
  if (expected.length < MIN_TOKEN_LENGTH) {
    throw new AppError("ไม่พบรายการที่ร้องขอ", { code: "NOT_FOUND", httpStatus: 404 });
  }

  const ip = getClientIpFromHeaders(request.headers) ?? "unknown";
  const limit = await consumeRateLimit(
    `ratelimit:ops:${hashRateLimitSubject(ip)}`,
    LIMIT.requests,
    LIMIT.windowSeconds,
  );
  if (!limit.allowed) {
    throw new AppError("เรียกถี่เกินกำหนด กรุณาลองใหม่ภายหลัง", {
      code: "RATE_LIMITED",
      httpStatus: 429,
    });
  }

  const presented = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  // Digests have one length, which timingSafeEqual requires.
  if (!presented || !timingSafeEqual(digest(presented), digest(expected))) {
    throw new AppError("ไม่ได้รับอนุญาต", { code: "UNAUTHENTICATED", httpStatus: 401 });
  }
}
