/** Request guards for multipart Route Handlers. */
import { AppError } from "@/lib/errors/app-error";
import { MAX_UPLOAD_BYTES, MULTIPART_OVERHEAD_BYTES } from "@/lib/storage/limits";

const tooLarge = () =>
  new AppError("ไฟล์มีขนาดใหญ่เกินกำหนด", { code: "FILE_TOO_LARGE", httpStatus: 413 });

/**
 * CSRF defence for cookie-authenticated Route Handlers, equivalent to the check
 * Next.js applies to Server Actions: the Origin must name the host being called.
 * Cross-site pages cannot forge either Origin or X-Forwarded-Host.
 */
export function assertSameOrigin(headers: Headers): void {
  const origin = headers.get("origin");
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host");

  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {
    originHost = null;
  }

  if (!originHost || originHost !== host) {
    throw new AppError("คำขอถูกปฏิเสธ", { code: "CROSS_ORIGIN", httpStatus: 403 });
  }
}

/** Reads the body without ever buffering more than `limit` bytes. */
export async function readLimitedBody(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw tooLarge();

  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = request.body?.getReader();

  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export const badUpload = (message: string) =>
  new AppError(message, { code: "INVALID_UPLOAD", httpStatus: 400 });

/** Parses a multipart upload within the size ceiling. */
export async function readUploadForm(request: Request): Promise<FormData> {
  const body = await readLimitedBody(request, MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES);

  try {
    return await new Response(body, {
      headers: { "content-type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    throw badUpload("รูปแบบข้อมูลอัปโหลดไม่ถูกต้อง");
  }
}
