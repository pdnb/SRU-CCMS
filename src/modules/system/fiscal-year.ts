/** Thai fiscal year: 1 October – 30 September, named by its ending Buddhist year. */
export function fiscalYearLabel(year: number): string {
  return `ปีงบประมาณ พ.ศ. ${year}`;
}

export function fiscalYearRange(year: number): { startDate: Date; endDate: Date } {
  const endCalendarYear = year - 543;
  return {
    startDate: new Date(Date.UTC(endCalendarYear - 1, 9, 1)),
    endDate: new Date(Date.UTC(endCalendarYear, 8, 30)),
  };
}

export function isFiscalYearRangeValid(startDate: Date, endDate: Date): boolean {
  return endDate.getTime() > startDate.getTime();
}

/** Calendar year (CE) in which the fiscal year starts. */
export function fiscalYearStartCalendarYear(year: number): number {
  return year - 544;
}
