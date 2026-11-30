/** Per-account ceiling on uploads, shared by every multipart Route Handler. */
import "server-only";
import { AppError } from "@/lib/errors/app-error";
import { consumeRateLimit, type RateLimitStore } from "@/lib/security/rate-limit";

export const UPLOAD_RATE_LIMIT = { limit: 30, windowSeconds: 10 * 60 };

export async function assertUploadAllowed(
  userId: string,
  store: RateLimitStore | null = null,
): Promise<void> {
  const result = await consumeRateLimit(
    `ratelimit:upload:${userId}`,
    UPLOAD_RATE_LIMIT.limit,
    UPLOAD_RATE_LIMIT.windowSeconds,
    store,
  );
  if (!result.allowed) {
    throw new AppError("อัปโหลดถี่เกินกำหนด กรุณารอสักครู่แล้วลองใหม่", {
      code: "UPLOAD_RATE_LIMITED",
      httpStatus: 429,
    });
  }
}
