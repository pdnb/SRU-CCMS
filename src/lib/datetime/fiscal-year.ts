import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);
dayjs.extend(timezone);

export const APP_TIME_ZONE = "Asia/Bangkok";
export const FISCAL_YEAR_START_MONTH = 10;

export interface FiscalYear {
  /** Buddhist Era year used in Thai government documents, e.g. 2569. */
  beYear: number;
  label: string;
  /** First instant of the fiscal year in Asia/Bangkok (1 October 00:00). */
  start: dayjs.Dayjs;
  /** Last instant of the fiscal year in Asia/Bangkok (30 September 23:59:59.999). */
  end: dayjs.Dayjs;
}

/**
 * Thai fiscal year runs 1 October – 30 September.
 * The fiscal year is labelled by its ending Buddhist Era year:
 * 1 Oct 2025 – 30 Sep 2026 = ปีงบประมาณ พ.ศ. 2569.
 */
export function getFiscalYear(
  input: Date | string | number = new Date(),
  timeZone: string = APP_TIME_ZONE,
): FiscalYear {
  const local = dayjs(input).tz(timeZone);
  // dayjs months are zero-based: October = 9
  const startYearCe =
    local.month() >= FISCAL_YEAR_START_MONTH - 1 ? local.year() : local.year() - 1;

  const start = dayjs.tz(`${startYearCe}-10-01 00:00:00`, timeZone);
  const end = start.add(1, "year").subtract(1, "millisecond");
  const beYear = startYearCe + 1 + 543;

  return {
    beYear,
    label: `ปีงบประมาณ พ.ศ. ${beYear}`,
    start,
    end,
  };
}

/** UTC boundaries suitable for database range queries. */
export function getFiscalYearRangeUtc(
  input: Date | string | number = new Date(),
  timeZone: string = APP_TIME_ZONE,
): { start: Date; end: Date } {
  const fiscalYear = getFiscalYear(input, timeZone);
  return { start: fiscalYear.start.toDate(), end: fiscalYear.end.toDate() };
}
