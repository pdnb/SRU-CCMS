import { AppError } from "@/lib/errors/app-error";

export const MAX_EXPORT_ROWS = 5_000;

/** A file with rows silently missing would not match the filters, so refuse. */
export function requireExportableSize(rowCount: number): void {
  if (rowCount > MAX_EXPORT_ROWS) {
    throw new AppError(
      `รายงานมี ${rowCount.toLocaleString("en-US")} แถว เกินขีดจำกัด ${MAX_EXPORT_ROWS.toLocaleString("en-US")} แถว กรุณากรองข้อมูลเพิ่ม`,
      { code: "TOO_MANY_ROWS", httpStatus: 422 },
    );
  }
}
