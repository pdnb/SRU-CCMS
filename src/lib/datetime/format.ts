import { APP_TIME_ZONE } from "@/lib/datetime/fiscal-year";

const THAI_BUDDHIST_LOCALE = "th-TH-u-ca-buddhist";

/**
 * Format a date for display in Thai with the Buddhist calendar and the
 * Asia/Bangkok time zone. Always use this helper instead of ad-hoc
 * `toLocaleString` calls so that timezone/BE handling stays consistent.
 */
export function formatThaiDate(
  value: Date | string | number,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
  timeZone: string = APP_TIME_ZONE,
): string {
  return new Intl.DateTimeFormat(THAI_BUDDHIST_LOCALE, { timeZone, ...options }).format(
    new Date(value),
  );
}

export function formatThaiDateTime(
  value: Date | string | number,
  timeZone: string = APP_TIME_ZONE,
): string {
  return formatThaiDate(value, { dateStyle: "medium", timeStyle: "short" }, timeZone);
}

export function formatThaiTime(
  value: Date | string | number,
  timeZone: string = APP_TIME_ZONE,
): string {
  return formatThaiDate(value, { timeStyle: "medium" }, timeZone);
}
