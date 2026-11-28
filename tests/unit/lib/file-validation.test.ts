import { describe, expect, it } from "vitest";
import { inspectUpload, sanitizeFileName } from "@/lib/security/file-validation";
import { pdfBytes, pngBytes, zipBytes } from "../../fixtures/files";

const MAX = 1024 * 1024;
const inspect = (name: string, bytes: Uint8Array, maxBytes = MAX) =>
  inspectUpload({ name, bytes, maxBytes });

const codeOf = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    return (error as { code: string }).code;
  }
  return "ACCEPTED";
};

describe("inspectUpload", () => {
  it("accepts a PDF and assigns the server's MIME type", () => {
    expect(inspect("report.PDF", pdfBytes())).toMatchObject({
      mimeType: "application/pdf",
      extension: "pdf",
    });
  });

  it("accepts images and Office documents whose content matches", () => {
    expect(inspect("a.png", pngBytes()).mimeType).toBe("image/png");
    expect(inspect("a.docx", zipBytes("[Content_Types].xml", "word/document.xml")).extension).toBe(
      "docx",
    );
    expect(inspect("a.xlsx", zipBytes("[Content_Types].xml", "xl/workbook.xml")).extension).toBe(
      "xlsx",
    );
    expect(inspect("a.csv", new TextEncoder().encode("ก,ข\n1,2\n")).mimeType).toBe("text/csv");
  });

  it.each([
    "run.exe",
    "page.html",
    "script.js",
    "icon.svg",
    "tool.sh",
    "macro.docm",
    "a.zip",
    "noext",
  ])("rejects the disallowed type %s", (name) => {
    expect(codeOf(() => inspect(name, pdfBytes()))).toBe("FILE_TYPE_NOT_ALLOWED");
  });

  it("rejects content that does not match the extension", () => {
    const executable = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
    expect(codeOf(() => inspect("invoice.pdf", executable))).toBe("FILE_CONTENT_MISMATCH");
    expect(codeOf(() => inspect("photo.png", pdfBytes()))).toBe("FILE_CONTENT_MISMATCH");
    expect(codeOf(() => inspect("notes.txt", executable))).toBe("FILE_CONTENT_MISMATCH");
  });

  it("rejects an arbitrary zip renamed to docx, and documents carrying macros", () => {
    expect(codeOf(() => inspect("a.docx", zipBytes("payload.exe")))).toBe("FILE_CONTENT_MISMATCH");
    expect(
      codeOf(() =>
        inspect(
          "a.docx",
          zipBytes("[Content_Types].xml", "word/document.xml", "word/vbaProject.bin"),
        ),
      ),
    ).toBe("FILE_CONTENT_MISMATCH");
  });

  it("enforces the size limit and rejects empty files", () => {
    expect(codeOf(() => inspect("a.pdf", pdfBytes(), 4))).toBe("FILE_TOO_LARGE");
    expect(codeOf(() => inspect("a.pdf", new Uint8Array()))).toBe("FILE_EMPTY");
  });
});

describe("sanitizeFileName", () => {
  it("drops directories and control characters but keeps Thai names", () => {
    expect(sanitizeFileName("..\\..\\etc/รายงาน\u0000 ผล\r\n.pdf")).toBe("รายงาน ผล.pdf");
  });

  it("removes bidirectional override characters used to disguise extensions", () => {
    expect(sanitizeFileName("evil‮fdp.png")).toBe("evilfdp.png");
  });

  it("keeps the extension when truncating a long name", () => {
    const result = sanitizeFileName(`${"ก".repeat(400)}.pdf`);
    expect(result.length).toBeLessThanOrEqual(255);
    expect(result.endsWith(".pdf")).toBe(true);
  });
});
