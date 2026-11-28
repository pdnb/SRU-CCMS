import "server-only";
import type { SeverityLevel, SystemStatus, SystemType } from "@/generated/prisma/enums";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewAsset } from "@/modules/asset-management/access";
import { requireLocation } from "@/modules/asset-management/asset-service";
import { canViewSystem } from "@/modules/infrastructure/access";
import { ACTIVE_INCIDENT_STATUSES } from "@/modules/infrastructure/incident-lifecycle";
import {
  auditRecord,
  changedFields,
  orDuplicate,
  requireActiveDepartment,
  requireActivePersonnel,
  requireDepartmentAuthority,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, invalid, missing } from "@/modules/work-management/errors";

export const systemNotFound = () => missing("SYSTEM_NOT_FOUND", "ไม่พบระบบที่ระบุ");

export interface SystemInput {
  code: string;
  name: string;
  type: SystemType;
  status: SystemStatus;
  criticality: SeverityLevel;
  departmentId: string;
  locationId?: string;
  assetId?: string;
  ownerPersonnelId?: string;
  hostSystemId?: string;
  hostname?: string;
  operatingSystem?: string;
  manufacturer?: string;
  model?: string;
  serviceUrl?: string;
  ssid?: string;
  description?: string;
}

const isWebAddress = (value: string): boolean => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

async function requireHost(
  tx: Tx,
  context: WorkContext,
  input: SystemInput,
  id: string | null,
): Promise<void> {
  const bad = () =>
    invalid("INVALID_HOST", "เฉพาะบริการเท่านั้นที่ระบุเครื่องให้บริการได้ และเครื่องนั้นต้องไม่ใช่บริการ");
  if (input.type !== "SERVICE" || input.hostSystemId === id) throw bad();

  const host = await tx.infrastructureSystem.findUnique({ where: { id: input.hostSystemId } });
  if (!host || !canViewSystem(context, host) || host.type === "SERVICE") throw bad();
  if (host.status === "RETIRED") throw bad();
}

async function assertMayRetire(tx: Tx, systemId: string): Promise<void> {
  const [addresses, incidents, hosted] = await Promise.all([
    tx.ipAddress.count({ where: { systemId, releasedAt: null } }),
    tx.infrastructureIncident.count({
      where: { systemId, status: { in: [...ACTIVE_INCIDENT_STATUSES] } },
    }),
    tx.infrastructureSystem.count({
      where: { hostSystemId: systemId, status: { not: "RETIRED" } },
    }),
  ]);

  if (addresses + incidents + hosted > 0) {
    throw conflict(
      "SYSTEM_IN_USE",
      `ยังจำหน่ายไม่ได้: IP ที่ใช้อยู่ ${addresses}, เหตุขัดข้องที่เปิดอยู่ ${incidents}, บริการบนเครื่อง ${hosted}`,
    );
  }
}

export async function saveSystem(
  id: string | null,
  input: SystemInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireDepartmentAuthority(context, "infrastructure.systems.manage", input.departmentId);
  if (input.serviceUrl && !isWebAddress(input.serviceUrl)) {
    throw invalid("INVALID_URL", "URL ของบริการต้องขึ้นต้นด้วย http:// หรือ https://");
  }

  const data = {
    code: input.code,
    name: input.name,
    type: input.type,
    status: input.status,
    criticality: input.criticality,
    departmentId: input.departmentId,
    locationId: input.locationId ?? null,
    assetId: input.assetId ?? null,
    ownerPersonnelId: input.ownerPersonnelId ?? null,
    hostSystemId: input.hostSystemId ?? null,
    hostname: input.hostname ?? null,
    operatingSystem: input.operatingSystem ?? null,
    manufacturer: input.manufacturer ?? null,
    model: input.model ?? null,
    serviceUrl: input.serviceUrl ?? null,
    ssid: input.ssid ?? null,
    description: input.description ?? null,
  };

  return orDuplicate("DUPLICATE_SYSTEM", "รหัสระบบหรือทรัพย์สินนี้ถูกใช้ในทะเบียนแล้ว", () =>
    transaction(async (tx) => {
      if (id) {
        await tx.$queryRaw`SELECT id FROM infrastructure_systems WHERE id = ${id}::uuid FOR UPDATE`;
      }
      const previous = id ? await tx.infrastructureSystem.findUnique({ where: { id } }) : null;
      if (id) {
        if (!previous || !canViewSystem(context, previous)) throw systemNotFound();
        requireDepartmentAuthority(context, "infrastructure.systems.manage", previous.departmentId);
      }

      if (data.departmentId !== previous?.departmentId) {
        await requireActiveDepartment(tx, data.departmentId);
      }
      if (data.locationId && data.locationId !== previous?.locationId) {
        await requireLocation(tx, data.locationId);
      }
      if (data.ownerPersonnelId && data.ownerPersonnelId !== previous?.ownerPersonnelId) {
        await requireActivePersonnel(tx, data.ownerPersonnelId);
      }
      if (data.assetId && data.assetId !== previous?.assetId) {
        const asset = await tx.asset.findUnique({ where: { id: data.assetId } });
        if (!asset || !canViewAsset(context, asset) || asset.status === "RETIRED") {
          throw invalid("ASSET_NOT_FOUND", "ไม่พบทรัพย์สินที่เลือก");
        }
      }
      if (input.hostSystemId && input.hostSystemId !== previous?.hostSystemId) {
        await requireHost(tx, context, input, id);
      } else if (data.hostSystemId && data.type !== "SERVICE") {
        throw invalid("INVALID_HOST", "เฉพาะบริการเท่านั้นที่ระบุเครื่องให้บริการได้");
      }
      if (id && data.type === "SERVICE" && previous?.type !== "SERVICE") {
        if (await tx.infrastructureSystem.count({ where: { hostSystemId: id } })) {
          throw invalid("INVALID_HOST", "ระบบนี้มีบริการทำงานอยู่ จึงเปลี่ยนเป็นบริการไม่ได้");
        }
      }
      if (id && data.status === "RETIRED" && previous?.status !== "RETIRED") {
        await assertMayRetire(tx, id);
      }

      const saved = id
        ? await tx.infrastructureSystem.update({ where: { id }, data })
        : await tx.infrastructureSystem.create({ data });
      await auditRecord(
        tx,
        actor,
        id ? "infrastructure.system.updated" : "infrastructure.system.created",
        "infrastructure_system",
        saved.id,
        previous ? changedFields(previous, data) : data,
      );

      return saved.id;
    }),
  );
}
