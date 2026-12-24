/** Choices for forms and filters. Services re-validate every submitted value. */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { Option } from "@/components/common/field-utils";
import type { PermissionCode } from "@/modules/identity/permissions";
import { canActOnDepartment } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";

export async function allDepartmentOptions(): Promise<Option[]> {
  const rows = await prisma.department.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true },
  });
  return rows.map((row) => ({ value: row.id, label: row.name }));
}

/** Active departments the user may act on with this permission. */
export async function departmentOptions(
  context: WorkContext,
  permission: PermissionCode,
): Promise<Option[]> {
  const rows = await prisma.department.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true },
  });
  return rows
    .filter((row) => canActOnDepartment(context, permission, row.id))
    .map((row) => ({ value: row.id, label: row.name }));
}

export async function personnelOptions(): Promise<Option[]> {
  const rows = await prisma.personnel.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    select: { id: true, displayName: true },
  });
  return rows.map((row) => ({ value: row.id, label: row.displayName }));
}

export async function locationOptions(): Promise<Option[]> {
  const rows = await prisma.assetLocation.findMany({
    where: { isActive: true },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  });
  return rows.map((row) => ({ value: row.id, label: `${row.code} ${row.name}` }));
}
