import "server-only";
import type { AssetMaintenance, Prisma } from "@/generated/prisma/client";
import type { AssetStatus, MaintenanceType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { canViewAsset } from "@/modules/asset-management/access";
import {
  auditAsset,
  changeAssetStatus,
  withLockedAsset,
} from "@/modules/asset-management/asset-transaction";
import { UNAVAILABLE_ASSET_STATUSES } from "@/modules/asset-management/rules";
import { canViewTicket } from "@/modules/helpdesk/access";
import { ticketShape } from "@/modules/helpdesk/ticket-transaction";
import { requireDepartmentAuthority, type Tx } from "@/modules/service-shared/records";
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

export interface MaintenanceInput {
  type: MaintenanceType;
  title: string;
  description?: string;
  vendor?: string;
  startedOn: Date;
  outOfService: boolean;
  ticketId?: string;
}

async function requireRelatedTicket(
  tx: Tx,
  context: WorkContext,
  ticketId: string,
  assetId: string,
): Promise<void> {
  const ticket = await tx.ticket.findUnique({
    where: { id: ticketId },
    include: { assignments: { where: { endedAt: null } } },
  });
  if (!ticket || !canViewTicket(context, ticketShape(ticket))) {
    throw invalid("TICKET_NOT_FOUND", "ไม่พบเรื่องแจ้งที่เลือก");
  }
  if (ticket.assetId && ticket.assetId !== assetId) {
    throw invalid("TICKET_MISMATCH", "เรื่องแจ้งที่เลือกเป็นของทรัพย์สินอื่น");
  }
}

export async function openAssetMaintenance(
  assetId: string,
  input: MaintenanceInput,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<string> {
  requireCan(context, "assets.maintenance.manage");

  return withLockedAsset(assetId, context, async (tx, asset) => {
    requireDepartmentAuthority(context, "assets.maintenance.manage", asset.departmentId);
    if (UNAVAILABLE_ASSET_STATUSES.includes(asset.status)) {
      throw conflict("ASSET_UNAVAILABLE", "ทรัพย์สินที่สูญหายหรือจำหน่ายแล้วบันทึกซ่อมไม่ได้");
    }
    if (input.outOfService && asset.status === "UNDER_MAINTENANCE") {
      throw conflict("ALREADY_IN_MAINTENANCE", "ทรัพย์สินนี้อยู่ระหว่างซ่อมบำรุงอยู่แล้ว");
    }
    if (input.ticketId) await requireRelatedTicket(tx, context, input.ticketId, assetId);

    const statusBefore = input.outOfService ? asset.status : null;
    const record = await tx.assetMaintenance.create({
      data: {
        ...input,
        assetId,
        statusBefore,
        createdById: actor.actorUserId,
        createdAt: now,
      },
    });
    await auditAsset(tx, actor, "asset.maintenance_opened", assetId, {
      maintenanceId: record.id,
      type: record.type,
      title: record.title,
    });
    if (input.outOfService) {
      await changeAssetStatus(tx, asset, "UNDER_MAINTENANCE", input.title, actor, now);
    }

    return record.id;
  });
}

/** Locks the asset first, then reads the record, so closure cannot race. */
async function closeMaintenance(
  maintenanceId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date,
  decide: (record: AssetMaintenance) => {
    data: Prisma.AssetMaintenanceUncheckedUpdateInput;
    assetStatus: AssetStatus | null;
    reason: string;
  },
): Promise<void> {
  requireCan(context, "assets.maintenance.manage");
  const notFound = () => missing("MAINTENANCE_NOT_FOUND", "ไม่พบรายการซ่อมบำรุง");

  const found = await prisma.assetMaintenance.findUnique({
    where: { id: maintenanceId },
    include: { asset: true },
  });
  if (!found || !canViewAsset(context, found.asset)) throw notFound();

  await withLockedAsset(found.assetId, context, async (tx, asset) => {
    requireDepartmentAuthority(context, "assets.maintenance.manage", asset.departmentId);
    const record = await tx.assetMaintenance.findUnique({ where: { id: maintenanceId } });
    if (!record) throw notFound();
    if (record.status !== "OPEN") throw maintenanceClosed();

    const { data, assetStatus, reason } = decide(record);
    await tx.assetMaintenance.update({
      where: { id: maintenanceId },
      data: { ...data, closedAt: now, closedById: actor.actorUserId },
    });
    await auditAsset(tx, actor, "asset.maintenance_closed", asset.id, {
      maintenanceId,
      status: String(data.status),
    });
    if (record.outOfService && assetStatus) {
      await changeAssetStatus(tx, asset, assetStatus, reason, actor, now);
    }
  });
}

export async function completeAssetMaintenance(
  maintenanceId: string,
  input: CompletionInput & { resultingStatus?: "IN_STOCK" | "IN_USE" | "DAMAGED" },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await closeMaintenance(maintenanceId, actor, context, now, (record) => {
    if (record.outOfService && !input.resultingStatus) {
      throw invalid("RESULTING_STATUS_REQUIRED", "กรุณาเลือกสถานะของทรัพย์สินหลังซ่อม");
    }
    const data = completionData(record.startedOn, input, now);

    return {
      data,
      assetStatus: input.resultingStatus ?? null,
      reason: `ปิดงานซ่อม: ${record.title}`,
    };
  });
}

export async function cancelAssetMaintenance(
  maintenanceId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await closeMaintenance(maintenanceId, actor, context, now, (record) => {
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการยกเลิก");

    return {
      data: { status: "CANCELLED" as const, result: note },
      assetStatus: record.statusBefore,
      reason: `ยกเลิกงานซ่อม: ${record.title}`,
    };
  });
}
