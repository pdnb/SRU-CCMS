import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import { canViewAsset } from "@/modules/asset-management/access";
import { visibleTicketWhere } from "@/modules/helpdesk/access";
import {
  canReportOn,
  canViewSystem,
  managesIncidents,
  visibleSubnetWhere,
  visibleSystemWhere,
} from "@/modules/infrastructure/access";
import { visibleIncidentWhere } from "@/modules/infrastructure/incident-access";
import { ACTIVE_INCIDENT_STATUSES } from "@/modules/infrastructure/incident-lifecycle";
import { findVisibleIncident, mayProgress } from "@/modules/infrastructure/incident-service";
import type { IncidentListQuery, SystemListQuery } from "@/modules/infrastructure/schemas";
import { systemNotFound } from "@/modules/infrastructure/system-service";
import { canActOnDepartment } from "@/modules/service-shared/records";
import { pageResult, pageWindow } from "@/modules/service-shared/schemas";
import type { WorkContext } from "@/modules/work-management/access";
import { missing } from "@/modules/work-management/errors";

const userName = {
  select: { username: true, email: true, profile: { select: { displayName: true } } },
} satisfies Prisma.UserDefaultArgs;

const RECENT = 50;
const activeIncidents = { status: { in: [...ACTIVE_INCIDENT_STATUSES] } };

export async function querySystems(context: WorkContext, query: SystemListQuery) {
  const filters: Prisma.InfrastructureSystemWhereInput[] = [visibleSystemWhere(context)];
  if (query.type !== "ALL") filters.push({ type: query.type });
  if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.criticality !== "ALL") filters.push({ criticality: query.criticality });
  if (query.departmentId) filters.push({ departmentId: query.departmentId });
  if (query.q) {
    const contains = { contains: query.q, mode: "insensitive" as const };
    filters.push({
      OR: [{ code: contains }, { name: contains }, { hostname: contains }, { ssid: contains }],
    });
  }

  const where: Prisma.InfrastructureSystemWhereInput = { AND: filters };
  const [systems, total] = await Promise.all([
    prisma.infrastructureSystem.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { code: "asc" }],
      ...pageWindow(query),
      include: {
        department: { select: { name: true } },
        owner: { select: { displayName: true } },
        _count: { select: { incidents: { where: activeIncidents } } },
      },
    }),
    prisma.infrastructureSystem.count({ where }),
  ]);

  return pageResult(systems, total, query);
}

export async function getSystemDetail(systemId: string, context: WorkContext) {
  const system = await prisma.infrastructureSystem.findUnique({
    where: { id: systemId },
    include: {
      department: { select: { name: true } },
      location: { select: { code: true, name: true } },
      owner: { select: { displayName: true } },
      asset: {
        select: {
          id: true,
          assetCode: true,
          name: true,
          departmentId: true,
          holderPersonnelId: true,
        },
      },
      host: { select: { id: true, code: true, name: true } },
      hosted: {
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true, status: true },
      },
      addresses: {
        where: { releasedAt: null },
        orderBy: { address: "asc" },
        include: { subnet: { select: { code: true, cidr: true } } },
      },
      incidents: { orderBy: { occurredAt: "desc" }, take: RECENT },
      maintenance: {
        orderBy: [{ startedOn: "desc" }, { createdAt: "desc" }],
        take: RECENT,
        include: { incident: { select: { incidentNo: true } }, createdBy: userName },
      },
    },
  });
  if (!system || !canViewSystem(context, system)) throw systemNotFound();

  return {
    system,
    incidents: system.incidents,
    maintenance: system.maintenance.map((row) => ({
      ...row,
      byName: displayNameOf(row.createdBy),
    })),
    canOpenAsset: system.asset ? canViewAsset(context, system.asset) : false,
    can: {
      manage: canActOnDepartment(context, "infrastructure.systems.manage", system.departmentId),
      report: canReportOn(context, system) && system.status !== "RETIRED",
    },
  };
}

export type SystemDetail = Awaited<ReturnType<typeof getSystemDetail>>;

export async function queryIncidents(context: WorkContext, query: IncidentListQuery) {
  const filters: Prisma.InfrastructureIncidentWhereInput[] = [visibleIncidentWhere(context)];
  if (query.status === "ACTIVE") filters.push(activeIncidents);
  else if (query.status !== "ALL") filters.push({ status: query.status });
  if (query.severity !== "ALL") filters.push({ severity: query.severity });
  if (query.systemId) filters.push({ systemId: query.systemId });
  if (query.q) {
    const contains = { contains: query.q, mode: "insensitive" as const };
    filters.push({
      OR: [{ incidentNo: contains }, { title: contains }, { system: { code: contains } }],
    });
  }

  const where: Prisma.InfrastructureIncidentWhereInput = { AND: filters };
  const [incidents, total] = await Promise.all([
    prisma.infrastructureIncident.findMany({
      where,
      orderBy: [{ [query.sort]: query.order }, { incidentNo: "desc" }],
      ...pageWindow(query),
      include: {
        system: { select: { code: true, name: true } },
        owner: { select: { displayName: true } },
      },
    }),
    prisma.infrastructureIncident.count({ where }),
  ]);

  return pageResult(incidents, total, query);
}

export async function getIncidentDetail(incidentId: string, context: WorkContext) {
  const found = await findVisibleIncident(incidentId, context);
  const [incident, tickets] = await Promise.all([
    prisma.infrastructureIncident.findUniqueOrThrow({
      where: { id: incidentId },
      include: {
        system: { select: { id: true, code: true, name: true } },
        owner: { select: { displayName: true } },
        reportedBy: userName,
        updates: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { author: userName } },
        maintenance: { orderBy: { startedOn: "desc" } },
      },
    }),
    found.ticketId
      ? prisma.ticket.findMany({
          where: { AND: [{ id: found.ticketId }, visibleTicketWhere(context)] },
          select: { id: true, ticketNo: true, title: true },
        })
      : [],
  ]);

  const manages = managesIncidents(context, found.system);
  const open = incident.status !== "CLOSED" && incident.status !== "CANCELLED";
  const progresses = open && mayProgress(context, found);
  const active = ACTIVE_INCIDENT_STATUSES.includes(incident.status);

  return {
    incident,
    ticket: tickets[0] ?? null,
    reportedByName: displayNameOf(incident.reportedBy),
    updates: incident.updates.map((row) => ({ ...row, byName: displayNameOf(row.author) })),
    durationMinutes: incident.resolvedAt
      ? Math.round((incident.resolvedAt.getTime() - incident.occurredAt.getTime()) / 60_000)
      : null,
    can: {
      note: progresses,
      investigate: progresses && incident.status === "OPEN",
      resolve: progresses && active,
      reopen: progresses && incident.status === "RESOLVED",
      close: manages && incident.status === "RESOLVED",
      cancel: manages && active,
      update: manages && open,
    },
  };
}

export type IncidentDetail = Awaited<ReturnType<typeof getIncidentDetail>>;

export async function listSubnets(context: WorkContext) {
  return prisma.ipSubnet.findMany({
    where: visibleSubnetWhere(context),
    orderBy: { code: "asc" },
    include: {
      department: { select: { name: true } },
      _count: { select: { addresses: { where: { releasedAt: null } } } },
    },
  });
}

export async function getSubnetDetail(subnetId: string, context: WorkContext) {
  const subnet = await prisma.ipSubnet.findFirst({
    where: { AND: [{ id: subnetId }, visibleSubnetWhere(context)] },
    include: {
      department: { select: { name: true } },
      addresses: {
        // In use first, then the most recent history.
        orderBy: [{ releasedAt: { sort: "desc", nulls: "first" } }, { address: "asc" }],
        take: 1000,
        include: {
          system: { select: { id: true, code: true, name: true } },
          allocatedBy: userName,
          releasedBy: userName,
        },
      },
    },
  });
  if (!subnet) throw missing("SUBNET_NOT_FOUND", "ไม่พบเครือข่ายย่อย");

  return {
    subnet,
    addresses: subnet.addresses.map((row) => ({
      ...row,
      allocatedByName: displayNameOf(row.allocatedBy),
      releasedByName: row.releasedBy ? displayNameOf(row.releasedBy) : null,
    })),
    can: {
      manage: canActOnDepartment(context, "infrastructure.systems.manage", subnet.departmentId),
    },
  };
}
