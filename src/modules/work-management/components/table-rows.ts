/** Dates are formatted on the server so client tables receive plain strings. */
import { formatThaiDate } from "@/lib/datetime/format";
import type { TaskListRow } from "@/modules/work-management/task-query-service";

export function toTaskTableRows(rows: TaskListRow[]) {
  return rows.map(({ dueDate, ...row }) => ({
    ...row,
    dueLabel: dueDate ? formatThaiDate(dueDate) : null,
  }));
}
