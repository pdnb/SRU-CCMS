import "server-only";
import { prisma } from "@/lib/db/prisma";
import { visibleAssetWhere } from "@/modules/asset-management/access";
import { visibleSystemWhere } from "@/modules/infrastructure/access";
import {
  departmentOptions,
  locationOptions,
  personnelOptions,
} from "@/modules/service-shared/form-options";
import type { WorkContext } from "@/modules/work-management/access";

export async function listHostOptions(context: WorkContext, excludeId?: string) {
  const hosts = await prisma.infrastructureSystem.findMany({
    where: {
      AND: [
        visibleSystemWhere(context),
        { type: { not: "SERVICE" }, status: { not: "RETIRED" } },
        excludeId ? { id: { not: excludeId } } : {},
      ],
    },
    orderBy: { code: "asc" },
    take: 500,
    select: { id: true, code: true, name: true },
  });
  return hosts.map((row) => ({ value: row.id, label: `${row.code} ${row.name}` }));
}

export async function loadSystemFormOptions(context: WorkContext, systemId?: string) {
  const [departments, locations, personnel, assets, hosts] = await Promise.all([
    departmentOptions(context, "infrastructure.systems.manage"),
    locationOptions(),
    personnelOptions(),
    prisma.asset.findMany({
      where: { AND: [visibleAssetWhere(context), { status: { not: "RETIRED" }, system: null }] },
      orderBy: { assetCode: "asc" },
      take: 500,
      select: { id: true, assetCode: true, name: true },
    }),
    listHostOptions(context, systemId),
  ]);

  return {
    departments,
    locations,
    personnel,
    assets: assets.map((row) => ({ value: row.id, label: `${row.assetCode} ${row.name}` })),
    hosts,
  };
}

export async function listSystemOptions(context: WorkContext) {
  const systems = await prisma.infrastructureSystem.findMany({
    where: { AND: [visibleSystemWhere(context), { status: { not: "RETIRED" } }] },
    orderBy: { code: "asc" },
    take: 500,
    select: { id: true, code: true, name: true, departmentId: true, ownerPersonnelId: true },
  });
  return systems.map((row) => ({ ...row, label: `${row.code} ${row.name}` }));
}
