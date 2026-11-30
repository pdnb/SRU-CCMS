/** Assets and systems that may be given a maintenance schedule. */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { canActOnDepartment } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";

export async function maintenanceTargetOptions(context: WorkContext) {
  const [assets, systems] = await Promise.all([
    prisma.asset.findMany({
      where: { status: { notIn: ["LOST", "RETIRED"] } },
      orderBy: { assetCode: "asc" },
      select: { id: true, assetCode: true, name: true, departmentId: true },
    }),
    prisma.infrastructureSystem.findMany({
      where: { status: { not: "RETIRED" } },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, departmentId: true },
    }),
  ]);
  const mine = (row: { departmentId: string }) =>
    canActOnDepartment(context, "maintenance.schedules.manage", row.departmentId);

  return [
    ...assets.filter(mine).map((row) => ({
      value: `asset:${row.id}`,
      label: `ทรัพย์สิน ${row.assetCode} ${row.name}`,
    })),
    ...systems.filter(mine).map((row) => ({
      value: `system:${row.id}`,
      label: `ระบบ ${row.code} ${row.name}`,
    })),
  ];
}
