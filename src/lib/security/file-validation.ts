/**
 * Upload inspection. Nothing the browser declares is trusted: the type is chosen
 * from an allowlisted extension, the bytes must match that type, and the stored
 * MIME type is the one defined here.
 */
import { AppError } from "@/lib/errors/app-error";

type Matcher = (bytes: Uint8Array) => boolean;

const startsWith =
  (...signature: number[]): Matcher =>
  (bytes) =>
    signature.every((value, index) => bytes[index] === value);

const ascii = (bytes: Uint8Array, start: number, end: number): string =>
  String.fromCharCode(...bytes.subarray(start, end));

/** Entry names from a ZIP central directory, or null when it is not a valid ZIP. */
function zipEntryNames(bytes: Uint8Array): string[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lowest = Math.max(0, bytes.length - 22 - 0xffff);

  for (let end = bytes.length - 22; end >= lowest; end -= 1) {
    if (view.getUint32(end, true) !== 0x06054b50) continue;

    const count = view.getUint16(end + 10, true);
    let offset = view.getUint32(end + 16, true);
    const names: string[] = [];

    for (let index = 0; index < count; index += 1) {
      if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) return null;
      const nameLength = view.getUint16(offset + 28, true);
      const skip = view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
      names.push(new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength)));
      offset += 46 + nameLength + skip;
    }

    return names;
  }

  return null;
}

const officeDocument =
  (folder: string): Matcher =>
  (bytes) => {
    if (!startsWith(0x50, 0x4b, 0x03, 0x04)(bytes)) return false;
    const names = zipEntryNames(bytes);
    return (
      names !== null &&
      names.includes("[Content_Types].xml") &&
      names.some((name) => name.startsWith(folder)) &&
      !names.some((name) => name.toLowerCase().endsWith("vbaproject.bin"))
    );
  };

const plainText: Matcher = (bytes) => {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return !/[\u0000-\u0008\u000b\u000e-\u001f]/.test(text);
  } catch {
    return false;
  }
};

const OOXML = "application/vnd.openxmlformats-officedocument";

const FILE_TYPES: Readonly<Record<string, { mimeType: string; matches: Matcher }>> = {
  pdf: { mimeType: "application/pdf", matches: startsWith(0x25, 0x50, 0x44, 0x46, 0x2d) },
  png: {
    mimeType: "image/png",
    matches: startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
  },
  jpg: { mimeType: "image/jpeg", matches: startsWith(0xff, 0xd8, 0xff) },
  jpeg: { mimeType: "image/jpeg", matches: startsWith(0xff, 0xd8, 0xff) },
  gif: {
    mimeType: "image/gif",
    matches: (bytes) => ["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6)),
  },
  webp: {
    mimeType: "image/webp",
    matches: (bytes) => ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP",
  },
  docx: {
    mimeType: `${OOXML}.wordprocessingml.document`,
    matches: officeDocument("word/"),
  },
  xlsx: { mimeType: `${OOXML}.spreadsheetml.sheet`, matches: officeDocument("xl/") },
  pptx: { mimeType: `${OOXML}.presentationml.presentation`, matches: officeDocument("ppt/") },
  txt: { mimeType: "text/plain", matches: plainText },
  csv: { mimeType: "text/csv", matches: plainText },
};

export const ALLOWED_EXTENSIONS: readonly string[] = Object.keys(FILE_TYPES);

const MAX_NAME_LENGTH = 255;

/** Display name only; storage keys never derive from it. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, "")
    .trim()
    .replace(/^\.+/, "");

  if (!cleaned) return "file";
  if (cleaned.length <= MAX_NAME_LENGTH) return cleaned;

  const dot = cleaned.lastIndexOf(".");
  const suffix = dot > 0 && cleaned.length - dot <= 16 ? cleaned.slice(dot) : "";
  return `${cleaned.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`;
}

const rejected = (code: string, message: string, httpStatus = 400): AppError =>
  new AppError(message, { code, httpStatus });

export function inspectUpload(input: { name: string; bytes: Uint8Array; maxBytes: number }) {
  const fileName = sanitizeFileName(input.name);

  if (input.bytes.length === 0) throw rejected("FILE_EMPTY", "ไฟล์ว่างเปล่า");

  if (input.bytes.length > input.maxBytes) {
    const limit = Math.floor((input.maxBytes / (1024 * 1024)) * 10) / 10;
    throw rejected("FILE_TOO_LARGE", `ไฟล์มีขนาดเกิน ${limit} MB`, 413);
  }

  const extension = fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
  const type = Object.hasOwn(FILE_TYPES, extension) ? FILE_TYPES[extension] : undefined;

  if (!type) {
    throw rejected(
      "FILE_TYPE_NOT_ALLOWED",
      `ไม่รองรับไฟล์ประเภทนี้ (รองรับ ${ALLOWED_EXTENSIONS.join(", ")})`,
    );
  }

  if (!type.matches(input.bytes)) {
    throw rejected("FILE_CONTENT_MISMATCH", "เนื้อหาไฟล์ไม่ตรงกับนามสกุล หรือมีมาโครที่ไม่อนุญาต");
  }

  return { fileName, extension, mimeType: type.mimeType };
}
