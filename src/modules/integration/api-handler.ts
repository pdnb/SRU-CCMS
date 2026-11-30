/** The one wrapper every `/api/v1` Route Handler goes through. */
import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiJsonError, NO_STORE } from "@/lib/http/api";
import { getClientIpFromHeaders } from "@/lib/http/request";
import { readLimitedBody } from "@/lib/http/upload-request";
import type { ApiScope } from "@/modules/integration/scopes";
import {
  ApiRateLimitError,
  authenticateApiToken,
  type ApiPrincipal,
} from "@/modules/integration/token-service";
import { AppError } from "@/lib/errors/app-error";

const MAX_JSON_BYTES = 32 * 1024;

export const apiData = (data: unknown, options: { status?: number; meta?: unknown } = {}) =>
  NextResponse.json(options.meta === undefined ? { data } : { data, meta: options.meta }, {
    status: options.status ?? 200,
    headers: { "Cache-Control": NO_STORE },
  });

function validationError(error: z.ZodError): NextResponse {
  const fields = Object.fromEntries(
    error.issues.map((issue) => [issue.path.join(".") || "body", issue.message]),
  );
  return NextResponse.json(
    { error: { code: "VALIDATION_ERROR", message: "ข้อมูลไม่ถูกต้อง", fields } },
    { status: 400, headers: { "Cache-Control": NO_STORE } },
  );
}

export async function readJson<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new AppError("รองรับเฉพาะ application/json", {
      code: "UNSUPPORTED_MEDIA_TYPE",
      httpStatus: 415,
    });
  }

  const body = await readLimitedBody(request, MAX_JSON_BYTES);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new AppError("รูปแบบ JSON ไม่ถูกต้อง", { code: "INVALID_JSON", httpStatus: 400 });
  }
  return schema.parse(value);
}

/** Authenticates by bearer token only; session cookies are never consulted. */
export async function handleApi(
  request: Request,
  scope: ApiScope,
  run: (principal: ApiPrincipal) => Promise<Response>,
): Promise<Response> {
  try {
    const principal = await authenticateApiToken(request.headers.get("authorization"), scope, {
      ipAddress: getClientIpFromHeaders(request.headers),
      userAgent: request.headers.get("user-agent")?.slice(0, 512) ?? null,
    });
    return await run(principal);
  } catch (error) {
    if (error instanceof z.ZodError) return validationError(error);

    const response = apiJsonError(error);
    if (response.status === 401) {
      response.headers.set("WWW-Authenticate", 'Bearer realm="sru-ccms"');
    }
    if (error instanceof ApiRateLimitError) {
      response.headers.set("Retry-After", String(error.retryAfterSeconds));
    }
    return response;
  }
}
