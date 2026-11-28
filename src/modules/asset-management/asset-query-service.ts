import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { displayNameOf } from "@/modules/identity/access";
import { canViewAsset, visibleAssetWhere } from "@/modules/asset-management/access";
import { assetNotFound } from "@/modules/asset-management/asset-transaction";
import type { AssetListQuery } from "@/modules/asset-management/schemas";
import { visibleTicketWhere } from "@/modules/helpdesk/access";
import { canActOnDepartment } from "@/modules/service-shared/records";
import { pageResult, pageWindow } from "@/modules/service-shared/schemas";
import { can, type WorkContext } from "@/modules/work-management/access";

const userName = {
  select: { username: true, email: true, profile: { select: { displayName: true } } },
} satisfies Prisma.UserDefaultArgs;

export async function queryAssets(context: WorkContext, query: AssetListQuery) {
  const filters: Prisma.AssetWhereInput[] = [visibleAssetWhere(context)];

  if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.categoryId) filters.push({ categoryId: query.categoryId });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.locationId) filters.push({ locationId: query.locationId });
  if (query.q) {
    const contains = { contains: query.q, mode: "insensitive" as const };
    filters.push({
      OR: [
        { assetCode: contains },
        { name: contains },
        { propertyNumber: contains },
        { serialNumber: contains },
      ],
    });
  }

  const where: Prisma.AssetWhereInput = { AND: filters };
  const primaryOrder: Prisma.AssetOrderByWithRelationInput =
    query.sort === "warrantyEndDate"
      ? { warrantyEndDate: { sort: query.order, nulls: "last" } }
      : { [query.sort]: query.order };

  const [assets, total] = await Promise.all([
    prisma.asset.findMany({
      where,
      orderBy: [primaryOrder, { assetCode: "desc" }],
      ...pageWindow(query),
      include: {
        category: { select: { name: true } },
        department: { select: { name: true } },
        location: { select: { name: true } },
        holder: { select: { displayName: true } },
      },
    }),
    prisma.asset.count({ where }),
  ]);

  return pageResult(assets, total, query);
}

const detailInclude = {
  category: { select: { name: true } },
  department: { select: { name: true } },
  location: { select: { name: true, building: true, floor: true, room: true } },
  holder: { select: { displayName: true } },
  createdBy: userName,
  transfers: {
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: {
      fromDepartment: { select: { name: true } },
      toDepartment: { select: { name: true } },
      fromLocation: { select: { name: true } },
      toLocation: { select: { name: true } },
      fromHolder: { select: { displayName: true } },
      toHolder: { select: { displayName: true } },
      transferredBy: userName,
    },
  },
  statusHistory: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: { actor: userName } },
  maintenance: {
    orderBy: [{ startedOn: "desc" }, { createdAt: "desc" }],
    include: {
      ticket: { select: { ticketNo: true } },
      createdBy: userName,
      closedBy: userName,
    },
  },
  labDevices: {
    where: { removedAt: null },
    include: { laboratory: { select: { id: true, name: true } } },
  },
  system: { select: { id: true, code: true, name: true } },
} satisfies Prisma.AssetInclude;

export async function getAssetDetail(assetId: string, context: WorkContext) {
  const asset = await prisma.asset.findUnique({ where: { id: assetId }, include: detailInclude });
  if (!asset || !canViewAsset(context, asset)) throw assetNotFound();

  // Service history only lists tickets the viewer may open.
  const tickets = await prisma.ticket.findMany({
    where: { AND: [{ assetId }, visibleTicketWhere(context)] },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, ticketNo: true, title: true, status: true, createdAt: true },
  });

  const may = (permission: Parameters<typeof canActOnDepartment>[1]) =>
    canActOnDepartment(context, permission, asset.departmentId);

  return {
    asset,
    tickets,
    createdByName: displayNameOf(asset.createdBy),
    transfers: asset.transfers.map((row) => ({ ...row, byName: displayNameOf(row.transferredBy) })),
    statusHistory: asset.statusHistory.map((row) => ({ ...row, byName: displayNameOf(row.actor) })),
    maintenance: asset.maintenance.map((row) => ({
      ...row,
      ticketNo: row.ticket?.ticketNo ?? null,
      byName: displayNameOf(row.createdBy),
      closedByName: row.closedBy ? displayNameOf(row.closedBy) : null,
    })),
    installedIn: asset.labDevices[0]?.laboratory ?? null,
    can: {
      edit: may("assets.registry.manage") && asset.status !== "RETIRED",
      changeStatus:
        may("assets.registry.manage") && !["RETIRED", "UNDER_MAINTENANCE"].includes(asset.status),
      transfer: may("assets.registry.transfer") && !["RETIRED", "LOST"].includes(asset.status),
      maintain: may("assets.maintenance.manage"),
      openMaintenance:
        may("assets.maintenance.manage") && !["RETIRED", "LOST"].includes(asset.status),
    },
  };
}

export type AssetDetail = Awaited<ReturnType<typeof getAssetDetail>>;

const WARRANTY_WINDOW_DAYS = 90;

/** Summary over the assets the viewer can see. */
export async function assetReport(context: WorkContext, today: Date = todayInBangkok()) {
  const where = visibleAssetWhere(context);
  const horizon = new Date(today.getTime() + WARRANTY_WINDOW_DAYS * 86_400_000);

  const [statusGroups, categoryGroups, departmentGroups, totals, expiring, maintenance] =
    await Promise.all([
      prisma.asset.groupBy({ by: ["status"], where, _count: { _all: true } }),
      prisma.asset.groupBy({ by: ["categoryId"], where, _count: { _all: true } }),
      prisma.asset.groupBy({
        by: ["departmentId"],
        where,
        _count: { _all: true },
        _sum: { purchasePrice: true },
      }),
      prisma.asset.aggregate({ where, _count: { _all: true }, _sum: { purchasePrice: true } }),
      prisma.asset.findMany({
        where: {
          AND: [
            where,
            { status: { not: "RETIRED" } },
            { warrantyEndDate: { gte: today, lte: horizon } },
          ],
        },
        orderBy: [{ warrantyEndDate: "asc" }, { assetCode: "asc" }],
        take: 50,
        select: { id: true, assetCode: true, name: true, warrantyEndDate: true },
      }),
      can(context, "assets.registry.read")
        ? prisma.assetMaintenance.aggregate({
            where: { status: "COMPLETED", asset: where },
            _count: { _all: true },
            _sum: { cost: true },
          })
        : null,
    ]);

  const [categories, departments] = await Promise.all([
    prisma.assetCategory.findMany({ select: { id: true, name: true } }),
    prisma.department.findMany({ select: { id: true, name: true } }),
  ]);
  const nameOf = (rows: Array<{ id: string; name: string }>, id: string) =>
    rows.find((row) => row.id === id)?.name ?? "—";

  return {
    total: totals._count._all,
    totalValue: totals._sum.purchasePrice?.toFixed(2) ?? "0.00",
    byStatus: statusGroups
      .map((group) => ({ status: group.status, count: group._count._all }))
      .sort((a, b) => a.status.localeCompare(b.status)),
    byCategory: categoryGroups
      .map((group) => ({ name: nameOf(categories, group.categoryId), count: group._count._all }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th")),
    byDepartment: departmentGroups
      .map((group) => ({
        name: nameOf(departments, group.departmentId),
        count: group._count._all,
        value: group._sum.purchasePrice?.toFixed(2) ?? "0.00",
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th")),
    warrantyExpiring: expiring,
    maintenanceCompleted: maintenance?._count._all ?? 0,
    maintenanceCost: maintenance?._sum.cost?.toFixed(2) ?? "0.00",
  };
}
