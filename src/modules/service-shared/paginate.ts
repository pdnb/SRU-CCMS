import { pageResult } from "@/modules/service-shared/schemas";

/** Pages a list that was already filtered, sorted and bounded on the server. */
export function paginate<T>(rows: readonly T[], page: number, pageSize = 20) {
  const current = Math.min(Math.max(1, page), Math.max(1, Math.ceil(rows.length / pageSize)));
  return pageResult(rows.slice((current - 1) * pageSize, current * pageSize), rows.length, {
    page: current,
    pageSize,
  });
}

export const pageNumber = (value: string | undefined): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
};
