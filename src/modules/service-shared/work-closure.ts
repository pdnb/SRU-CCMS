/** Rules shared by asset and infrastructure maintenance records. */
import { todayInBangkok } from "@/lib/datetime/date-only";
import { conflict, invalid, requireText } from "@/modules/work-management/errors";

export interface CompletionInput {
  completedOn: Date;
  result: string;
  cost?: string;
}

export const maintenanceClosed = () => conflict("MAINTENANCE_CLOSED", "รายการนี้ปิดแล้ว จึงแก้ไขไม่ได้");

export function completionData(startedOn: Date, input: CompletionInput, now: Date) {
  if (input.completedOn < startedOn) {
    throw invalid("INVALID_DATE_RANGE", "วันที่เสร็จต้องไม่ก่อนวันเริ่ม");
  }
  if (input.completedOn > todayInBangkok(now)) {
    throw invalid("DATE_IN_FUTURE", "วันที่เสร็จต้องไม่เกินวันนี้");
  }

  return {
    status: "COMPLETED" as const,
    completedOn: input.completedOn,
    result: requireText(input.result, "RESULT_REQUIRED", "กรุณาบันทึกผลการดำเนินการ"),
    cost: input.cost ?? null,
  };
}
