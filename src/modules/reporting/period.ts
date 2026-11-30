/**
 * Date windows used by reports and the calendar. DATE columns compare with
 * calendar days; timestamps are cut at midnight in Asia/Bangkok. Pure.
 */
const BANGKOK_OFFSET_MS = 7 * 3_600_000; // no daylight saving
const DAY_MS = 86_400_000;

export interface DateWindow {
  /** For DATE columns, both ends inclusive. */
  dates: { gte: Date; lte: Date };
  /** For timestamptz columns, half open. */
  instants: { gte: Date; lt: Date };
}

export function dateWindow(first: Date, last: Date): DateWindow {
  return {
    dates: { gte: first, lte: last },
    instants: {
      gte: new Date(first.getTime() - BANGKOK_OFFSET_MS),
      lt: new Date(last.getTime() + DAY_MS - BANGKOK_OFFSET_MS),
    },
  };
}

export const fiscalWindow = (year: { startDate: Date; endDate: Date }): DateWindow =>
  dateWindow(year.startDate, year.endDate);

/** `YYYY-MM` between 2000 and 2100. */
export function monthWindow(month: string): DateWindow {
  const match = /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw new RangeError(`invalid month: ${month}`);
  const [year, index] = [Number(match[1]), Number(match[2]) - 1];

  return dateWindow(new Date(Date.UTC(year, index, 1)), new Date(Date.UTC(year, index + 1, 0)));
}

/** Calendar day in Asia/Bangkok of an instant, as UTC midnight. */
export const bangkokDay = (instant: Date): Date =>
  new Date(Math.floor((instant.getTime() + BANGKOK_OFFSET_MS) / DAY_MS) * DAY_MS);
