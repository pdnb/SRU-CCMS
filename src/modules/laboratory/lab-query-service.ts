import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import { visibleAssetWhere } from "@/modules/asset-management/access";
import { canInspectLab, canViewLab, visibleLabWhere } from "@/modules/laboratory/access";
import type { LabListQuery } from "@/modules/laboratory/schemas";
import { canActOnDepartment } from "@/modules/service-shared/records";
import { pageResult, pageWindow } from "@/modules/service-shared/schemas";
import { can, type WorkContext } from "@/modules/work-management/access";
import { missing } from "@/modules/work-management/errors";

const userName = {
  select: { username: true, email: true, profile: { select: { displayName: true } } },
} satisfies Prisma.UserDefaultArgs;

export async function queryLaboratories(context: WorkContext, query: LabListQuery) {
  const filters: Prisma.LaboratoryWhereInput[] = [visibleLabWhere(context)];
  if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.q) {
    const contains = { contains: query.q, mode: "insensitive" as const };
    filters.push({
      OR: [{ code: contains }, { name: contains }, { location: { building: contains } }],
    });
  }

  const where: Prisma.LaboratoryWhereInput = { AND: filters };
  const [labs, total] = await Promise.all([
    prisma.laboratory.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { code: "asc" }],
      ...pageWindow(query),
      include: {
        location: { select: { building: true, floor: true, room: true } },
        department: { select: { name: true } },
        caretaker: { select: { displayName: true } },
        _count: { select: { devices: { where: { removedAt: null } } } },
      },
    }),
    prisma.laboratory.count({ where }),
  ]);

  return pageResult(labs, total, query);
}

const RECENT = 50;

export async function getLaboratoryDetail(labId: string, context: WorkContext) {
  const lab = await prisma.laboratory.findUnique({
    where: { id: labId },
    include: {
      location: true,
      department: { select: { name: true } },
      caretaker: { select: { displayName: true } },
      devices: {
        orderBy: [{ position: "asc" }, { installedAt: "asc" }],
        include: {
          asset: {
            select: { id: true, assetCode: true, name: true, status: true, specification: true },
          },
          installedBy: userName,
          removedBy: userName,
        },
      },
      inspections: {
        orderBy: [{ inspectedOn: "desc" }, { createdAt: "desc" }],
        take: RECENT,
        include: { inspector: userName },
      },
      usages: { orderBy: { startsAt: "desc" }, take: RECENT, include: { recordedBy: userName } },
    },
  });
  if (!lab || !canViewLab(context, lab)) {
    throw missing("LAB_NOT_FOUND", "ไม่พบห้องปฏิบัติการ");
  }

  // Maintenance counts for the room only while the machine was installed in it.
  const stays = lab.devices.map((device) => ({
    assetId: device.assetId,
    startedOn: {
      gte: todayInBangkok(device.installedAt),
      ...(device.removedAt ? { lte: todayInBangkok(device.removedAt) } : {}),
    },
  }));
  const maintenance = stays.length
    ? await prisma.assetMaintenance.findMany({
        where: { OR: stays },
        orderBy: [{ startedOn: "desc" }, { createdAt: "desc" }],
        take: RECENT,
        include: { asset: { select: { id: true, assetCode: true, name: true } } },
      })
    : [];

  const manages = canActOnDepartment(context, "labs.rooms.manage", lab.departmentId);
  const inspects = canInspectLab(context, lab);

  return {
    lab,
    maintenance,
    devices: lab.devices.filter((device) => device.removedAt === null),
    removedDevices: lab.devices
      .filter((device) => device.removedAt !== null)
      .map((device) => ({
        ...device,
        removedByName: device.removedBy ? displayNameOf(device.removedBy) : null,
      })),
    inspections: lab.inspections.map((row) => ({ ...row, byName: displayNameOf(row.inspector) })),
    usages: lab.usages.map((row) => ({
      ...row,
      byName: displayNameOf(row.recordedBy),
      cancellable:
        row.cancelledAt === null &&
        can(context, "labs.rooms.inspect") &&
        (manages || (inspects && row.recordedById === context.userId)),
    })),
    can: { manage: manages, inspect: inspects },
  };
}

export type LaboratoryDetail = Awaited<ReturnType<typeof getLaboratoryDetail>>;

/** Assets that may be installed: visible, manageable, available and not in a room. */
export async function listInstallableAssets(context: WorkContext) {
  const assets = await prisma.asset.findMany({
    where: {
      AND: [
        visibleAssetWhere(context),
        { status: { notIn: ["LOST", "RETIRED"] } },
        { labDevices: { none: { removedAt: null } } },
      ],
    },
    orderBy: { assetCode: "asc" },
    take: 500,
    select: { id: true, assetCode: true, name: true, departmentId: true },
  });

  return assets.filter((asset) =>
    canActOnDepartment(context, "labs.rooms.manage", asset.departmentId),
  );
}
