/**
 * Application-level error with a safe, user-facing message and a stable code.
 * Internal details belong in the cause (server logs) — never in API responses.
 */
export class AppError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly isOperational: boolean;

  constructor(
    message: string,
    options: {
      code?: string;
      httpStatus?: number;
      cause?: unknown;
      isOperational?: boolean;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AppError";
    this.code = options.code ?? "APP_ERROR";
    this.httpStatus = options.httpStatus ?? 500;
    this.isOperational = options.isOperational ?? true;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Safe message for clients; unknown errors become a generic message. */
export function toPublicErrorMessage(error: unknown): string {
  if (isAppError(error) && error.isOperational) {
    return error.message;
  }

  return "เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง";
}
