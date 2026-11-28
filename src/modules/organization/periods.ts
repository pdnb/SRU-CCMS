import { AppError } from "@/lib/errors/app-error";
import { todayInBangkok } from "@/lib/datetime/date-only";

/**
 * Rules for dated history rows. Periods are inclusive on both ends and an open
 * row (`endDate IS NULL`) is the current one, so a future date would take effect
 * immediately — therefore future effective dates are not accepted.
 * PostgreSQL exclusion constraints enforce non-overlap as the final guarantee.
 */
export function assertNotFuture(date: Date): void {
  if (date.getTime() > todayInBangkok().getTime()) {
    throw new AppError("ไม่สามารถระบุวันที่ล่วงหน้าได้ (ต้องไม่เกินวันนี้)", {
      code: "DATE_IN_FUTURE",
      httpStatus: 400,
    });
  }
}

/** Filter matching closed periods that still cover `startDate` or later. */
export function endsOnOrAfter(startDate: Date): { endDate: { gte: Date } } {
  return { endDate: { gte: startDate } };
}

export function periodOverlapError(): AppError {
  return new AppError("ช่วงเวลาซ้อนทับกับประวัติเดิม วันที่เริ่มต้องหลังวันสิ้นสุดของช่วงก่อนหน้า", {
    code: "PERIOD_OVERLAP",
    httpStatus: 409,
  });
}
