import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { APP_TIME_ZONE } from "@/lib/datetime/fiscal-year";

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * Today's calendar date in Asia/Bangkok, encoded as UTC midnight so it can be
 * compared with and stored in PostgreSQL `DATE` columns.
 */
export function todayInBangkok(now: Date = new Date()): Date {
  const local = dayjs(now).tz(APP_TIME_ZONE).format("YYYY-MM-DD");
  return new Date(`${local}T00:00:00.000Z`);
}
