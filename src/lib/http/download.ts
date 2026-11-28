import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/http/api";

/** RFC 6266: an ASCII fallback plus the real (possibly Thai) name. */
function contentDisposition(fileName: string): string {
  const extension = /.[a-z0-9]+$/i.exec(fileName)?.[0]?.toLowerCase() ?? "";
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="download${extension}"; filename*=UTF-8''${encoded}`;
}

/** A private file: always downloaded, never rendered in the application origin. */
export function fileDownload(file: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}): NextResponse {
  return new NextResponse(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.bytes.byteLength),
      "Content-Disposition": contentDisposition(file.fileName),
      "Cache-Control": `private, ${NO_STORE}`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
