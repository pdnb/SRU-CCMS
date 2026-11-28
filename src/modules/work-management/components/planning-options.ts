/** Turns planning service results into select options. */
import { fiscalYearLabel } from "@/modules/system/fiscal-year";
import type { listPlanningFormOptions } from "@/modules/work-management/form-options-service";

type PlanningOptions = Awaited<ReturnType<typeof listPlanningFormOptions>>;

export function toPlanningOptions(options: PlanningOptions) {
  return {
    departments: options.departments.map((row) => ({ value: row.id, label: row.name })),
    fiscalYears: options.fiscalYears.map((row) => ({
      value: row.id,
      label: `${fiscalYearLabel(row.year)}${row.isCurrent ? " (ปัจจุบัน)" : ""}`,
    })),
    managers: options.managers.map((row) => ({ value: row.id, label: row.displayName })),
    currentFiscalYearId:
      options.fiscalYears.find((row) => row.isCurrent)?.id ?? options.fiscalYears[0]?.id ?? "",
  };
}
