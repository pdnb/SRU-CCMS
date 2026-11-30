import type { ReportKey } from "@/modules/reporting/definitions";
import type { ReportFilters } from "@/modules/reporting/schemas";

/** Download link carrying exactly the parsed filters the screen was built from. */
export function exportHref(key: ReportKey, format: "xlsx" | "pdf", filters: ReportFilters): string {
  const query = new URLSearchParams({ format });
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined) query.set(name, value);
  }
  return `/api/reports/${key}/export?${query}`;
}
