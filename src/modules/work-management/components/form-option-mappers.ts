/** Turns service results into select options. */
import type { listTaskFormOptions } from "@/modules/work-management/form-options-service";

type FormOptions = Awaited<ReturnType<typeof listTaskFormOptions>>;

export function toTaskFieldOptions(options: FormOptions) {
  return {
    departments: options.departments.map((row) => ({ value: row.id, label: row.name })),
    teams: options.teams.map((row) => ({
      value: row.id,
      label: `${row.name} (${row.department.name})`,
    })),
    projects: options.projects.map((row) => ({ value: row.id, label: `${row.code} ${row.name}` })),
    workflows: options.workflows.map((row) => ({
      value: row.id,
      label: row.isDefault ? `${row.name} (ค่าเริ่มต้น)` : row.name,
    })),
  };
}

export function toPeopleOptions(options: FormOptions) {
  return options.people.map((person) => ({
    value: person.id,
    label: `${person.displayName} (${person.employeeCode})${person.userId ? "" : " · ยังไม่มีบัญชี"}`,
  }));
}
