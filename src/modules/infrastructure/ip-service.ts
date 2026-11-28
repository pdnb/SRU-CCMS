import "server-only";
import type { IpStatus } from "@/generated/prisma/enums";
import { isExclusionError, isUniqueError } from "@/lib/db/errors";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewSystem } from "@/modules/infrastructure/access";
import { addressProblem, parseCidr, parseIpAddress } from "@/modules/infrastructure/ip";
import { systemNotFound } from "@/modules/infrastructure/system-service";
import {
  auditRecord,
  canActOnDepartment,
  changedFields,
  requireActiveDepartment,
  requireDepartmentAuthority,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, invalid, missing, requireCan } from "@/modules/work-management/errors";

const MANAGE = "infrastructure.systems.manage";
const subnetNotFound = () => missing("SUBNET_NOT_FOUND", "ไม่พบเครือข่ายย่อย");

export interface SubnetInput {
  code: string;
  name: string;
  cidr: string;
  gateway?: string;
  vlanId?: number;
  departmentId: string;
  description?: string;
  isActive: boolean;
}

async function lockSubnet(tx: Tx, subnetId: string, context: WorkContext) {
  await tx.$queryRaw`SELECT id FROM ip_subnets WHERE id = ${subnetId}::uuid FOR UPDATE`;
  const subnet = await tx.ipSubnet.findUnique({ where: { id: subnetId } });
  if (!subnet || !canActOnDepartment(context, MANAGE, subnet.departmentId)) throw subnetNotFound();
  return subnet;
}

export async function saveSubnet(
  id: string | null,
  input: SubnetInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireDepartmentAuthority(context, MANAGE, input.departmentId);

  const network = parseCidr(input.cidr);
  if (!network) {
    throw invalid("INVALID_CIDR", "กรุณาระบุเลขเครือข่ายแบบ CIDR เช่น 192.168.10.0/24");
  }
  let gateway: string | null = null;
  if (input.gateway) {
    gateway = parseIpAddress(input.gateway);
    if (!gateway || addressProblem(network, gateway)) {
      throw invalid("INVALID_GATEWAY", "gateway ต้องเป็นหมายเลขที่ใช้งานได้ภายในเครือข่าย");
    }
  }
  const data = {
    code: input.code,
    name: input.name,
    cidr: network.text,
    gateway,
    vlanId: input.vlanId ?? null,
    departmentId: input.departmentId,
    description: input.description ?? null,
    isActive: input.isActive,
  };

  const overlap = () => conflict("SUBNET_OVERLAP", "เครือข่ายนี้ซ้อนกับเครือข่ายที่มีอยู่");

  try {
    return await transaction(async (tx) => {
      const previous = id ? await lockSubnet(tx, id, context) : null;
      if (data.departmentId !== previous?.departmentId) {
        await requireActiveDepartment(tx, data.departmentId);
      }
      if (previous && previous.cidr !== data.cidr) {
        // Released rows count too: history must stay inside its network.
        if (await tx.ipAddress.count({ where: { subnetId: id! } })) {
          throw conflict("SUBNET_IN_USE", "เครือข่ายที่เคยจ่าย IP แล้วเปลี่ยนเลขเครือข่ายไม่ได้");
        }
      }

      const saved = id
        ? await tx.ipSubnet.update({ where: { id }, data })
        : await tx.ipSubnet.create({ data });
      await auditRecord(
        tx,
        actor,
        id ? "infrastructure.subnet.updated" : "infrastructure.subnet.created",
        "ip_subnet",
        saved.id,
        previous ? changedFields(previous, data) : data,
      );
      return saved.id;
    });
  } catch (error) {
    if (isExclusionError(error)) throw overlap();
    if (isUniqueError(error)) {
      if (
        await prisma.ipSubnet.count({ where: { cidr: data.cidr, NOT: { id: id ?? undefined } } })
      ) {
        throw overlap();
      }
      throw conflict("DUPLICATE_CODE", "รหัสเครือข่ายนี้ถูกใช้แล้ว");
    }
    throw error;
  }
}

export interface AllocationInput {
  address: string;
  status: IpStatus;
  systemId?: string;
  hostname?: string;
  description?: string;
}

export async function allocateIp(
  subnetId: string,
  input: AllocationInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, MANAGE);
  const inUse = () => conflict("IP_IN_USE", "หมายเลข IP นี้ถูกใช้อยู่แล้ว");

  try {
    return await transaction(async (tx) => {
      const subnet = await lockSubnet(tx, subnetId, context);
      if (!subnet.isActive) throw conflict("SUBNET_INACTIVE", "เครือข่ายนี้ปิดใช้งานแล้ว");

      const address = parseIpAddress(input.address);
      if (!address) throw invalid("INVALID_IP", "รูปแบบหมายเลข IP ไม่ถูกต้อง");
      const problem = addressProblem(parseCidr(subnet.cidr)!, address);
      if (problem === "OUTSIDE") {
        throw invalid("IP_OUTSIDE_SUBNET", `หมายเลขนี้อยู่นอกเครือข่าย ${subnet.cidr}`);
      }
      if (problem === "RESERVED") {
        throw invalid("IP_RESERVED", "หมายเลขเครือข่ายและ broadcast ใช้กำหนดให้อุปกรณ์ไม่ได้");
      }
      if (input.systemId) {
        const system = await tx.infrastructureSystem.findUnique({ where: { id: input.systemId } });
        if (!system || !canViewSystem(context, system) || system.status === "RETIRED") {
          throw systemNotFound();
        }
      }

      const row = await tx.ipAddress.create({
        data: {
          ...input,
          address,
          subnetId,
          allocatedById: actor.actorUserId,
          allocatedAt: now,
        },
      });
      await auditRecord(tx, actor, "infrastructure.ip.allocated", "ip_subnet", subnetId, {
        ipId: row.id,
        address,
        systemId: input.systemId ?? null,
      });

      return row.id;
    });
  } catch (error) {
    if (isUniqueError(error)) throw inUse();
    throw error;
  }
}

export async function releaseIp(
  ipId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, MANAGE);
  const notFound = () => missing("IP_NOT_FOUND", "ไม่พบรายการ IP");
  const found = await prisma.ipAddress.findUnique({ where: { id: ipId } });
  if (!found) throw notFound();

  await transaction(async (tx) => {
    await lockSubnet(tx, found.subnetId, context);
    const row = await tx.ipAddress.findUnique({ where: { id: ipId } });
    if (!row) throw notFound();
    if (row.releasedAt) throw conflict("IP_ALREADY_RELEASED", "หมายเลขนี้ถูกคืนแล้ว");

    await tx.ipAddress.update({
      where: { id: ipId },
      data: { releasedAt: now, releasedById: actor.actorUserId },
    });
    await auditRecord(tx, actor, "infrastructure.ip.released", "ip_subnet", row.subnetId, {
      ipId,
      address: row.address,
      systemId: row.systemId,
    });
  });

  return found.subnetId;
}
