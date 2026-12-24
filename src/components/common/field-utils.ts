/** Helpers for building field options and defaults, on the server or the client. */
export interface Option {
  value: string;
  label: string;
}

export const toDateInput = (value: Date | null | undefined): string =>
  value ? value.toISOString().slice(0, 10) : "";

export const toOptions = <T extends string>(labels: Readonly<Record<T, string>>): Option[] =>
  (Object.entries(labels) as Array<[T, string]>).map(([value, label]) => ({ value, label }));

/** Keeps a record's current choice selectable even if it is no longer offered. */
export function withCurrent(options: Option[], current: Option | null | undefined): Option[] {
  if (!current || options.some((option) => option.value === current.value)) return options;
  return [current, ...options];
}

/** Table cell saying whether a setting is in use. */
export const activeCell = (isActive: boolean) => ({
  tags: [isActive ? { label: "ใช้งาน", color: "green" } : { label: "ปิดใช้งาน" }],
});
