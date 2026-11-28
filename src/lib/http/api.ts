import "server-only";
import { NextResponse } from "next/server";
import { AppError, isAppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";

export const NO_STORE = "no-store, max-age=0";

export function apiJsonError(error: unknown): NextResponse {
  if (isAppError(error)) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message } },
      { status: error.httpStatus, headers: { "Cache-Control": NO_STORE } },
    );
  }

  logger.error({ err: error }, "Unhandled API error");
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: "เกิดข้อผิดพลาดภายในระบบ" } },
    { status: 500, headers: { "Cache-Control": NO_STORE } },
  );
}

export { AppError };
