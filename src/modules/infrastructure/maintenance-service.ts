import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { MaintenanceType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewSystem } from "@/modules/infrastructure/access";
import { systemNotFound } from "@/modules/infrastructure/system-service";
import {
  auditRecord,
  requireDepartmentAuthority,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import {
  completionData,
  maintenanceClosed,
  type CompletionInput,
} from "@/modules/service-shared/work-closure";
import type { WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  invalid,
  missing,
  requireCan,
  requireText,
} from "@/modules/work-management/errors";

const MANAGE = "infrastructure.systems.manage";

export interface SystemMaintenanceInput {
  type: MaintenanceType;
  title: string;
  description?: string;
  vendor?: string;
  startedOn: Date;
  incidentId?: string;
}

async function lockSystem(tx: Tx, systemId: string, context: WorkContext) {
  await tx.$queryRaw`SELECT id FROM infrastructure_systems WHERE id = ${systemId}::uuid FOR UPDATE`;
  const system = await tx.infrastructureSystem.findUnique({ where: { id: systemId } });
  if (!system || !canViewSystem(context, system)) throw systemNotFound();
  requireDepartmentAuthority(context, MANAGE, system.departmentId);
  return system;
}

export async function openSystemMaintenance(
  systemId: string,
  input: SystemMaintenanceInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, MANAGE);

  return transaction(async (tx) => {
    const system = await lockSystem(tx, systemId, context);
    if (system.status === "RETIRED") throw conflict("SYSTEM_RETIRED", "ระบบนี้จำหน่ายแล้ว");
    if (input.incidentId) {
      const incident = await tx.infrastructureIncident.findUnique({
        where: { id: input.incidentId },
      });
      if (incident?.systemId !== systemId) {
        throw invalid("INCIDENT_MISMATCH", "เหตุขัดข้องที่เลือกไม่ใช่ของระบบนี้");
      }
    }

    const record = await tx.infrastructureMaintenance.create({
      data: { ...input, systemId, createdById: actor.actorUserId, createdAt: now },
    });
    await auditRecord(
      tx,
      actor,
      "infrastructure.maintenance.opened",
      "infrastructure_system",
      systemId,
      { maintenanceId: record.id, title: record.title },
    );

    return record.id;
  });
}

async function closeMaintenance(
  maintenanceId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date,
  decide: (startedOn: Date) => Prisma.InfrastructureMaintenanceUncheckedUpdateInput,
): Promise<void> {
  requireCan(context, MANAGE);
  const notFound = () => missing("MAINTENANCE_NOT_FOUND", "ไม่พบรายการบำรุงรักษา");
  const found = await prisma.infrastructureMaintenance.findUnique({ where: { id: maintenanceId } });
  if (!found) throw notFound();

  await transaction(async (tx) => {
    await lockSystem(tx, found.systemId, context);
    const record = await tx.infrastructureMaintenance.findUnique({ where: { id: maintenanceId } });
    if (!record) throw notFound();
    if (record.status !== "OPEN") throw maintenanceClosed();

    const data = decide(record.startedOn);
    await tx.infrastructureMaintenance.update({
      where: { id: maintenanceId },
      data: { ...data, closedAt: now, closedById: actor.actorUserId },
    });
    await auditRecord(
      tx,
      actor,
      "infrastructure.maintenance.closed",
      "infrastructure_system",
      record.systemId,
      { maintenanceId, status: String(data.status) },
    );
  });
}

export const completeSystemMaintenance = (
  maintenanceId: string,
  input: CompletionInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
) =>
  closeMaintenance(maintenanceId, actor, context, now, (startedOn) =>
    completionData(startedOn, input, now),
  );

export const cancelSystemMaintenance = (
  maintenanceId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
) =>
  closeMaintenance(maintenanceId, actor, context, now, () => ({
    status: "CANCELLED",
    result: requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการยกเลิก"),
  }));
