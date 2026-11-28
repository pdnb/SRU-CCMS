/** Organisation-wide workload criteria and evaluation periods. */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { WorkloadPeriodStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import { PERIOD_TRANSITIONS } from "@/modules/personnel-workload/rules";
import type {
  WorkloadCategoryInput,
  WorkloadGroupInput,
  WorkloadItemInput,
  WorkloadPeriodInput,
} from "@/modules/personnel-workload/schemas";
import {
  auditRecord,
  orDuplicate,
  requireOpenFiscalYear,
  requireOrganizationWide,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, invalid, missing } from "@/modules/work-management/errors";

const PERMISSION = "workload.config.manage";

const configNotFound = () => missing("WORKLOAD_CONFIG_NOT_FOUND", "ไม่พบข้อมูลที่ระบุ");

/** Authorises, writes inside a transaction, audits, and names code clashes. */
async function saveConfig(
  entity: "category" | "group" | "item" | "period",
  id: string | undefined,
  actor: ActorContext,
  context: WorkContext,
  changes: Prisma.InputJsonValue,
  write: (tx: Tx) => Promise<{ id: string }>,
): Promise<string> {
  requireOrganizationWide(context, PERMISSION);

  return orDuplicate("DUPLICATE_WORKLOAD_CODE", "รหัสนี้ถูกใช้งานแล้ว", () =>
    transaction(async (tx) => {
      const row = await write(tx);
      await auditRecord(
        tx,
        actor,
        `workload.${entity}.${id ? "updated" : "created"}`,
        `workload_${entity}`,
        row.id,
        changes,
      );
      return row.id;
    }),
  );
}

export function saveWorkloadCategory(
  input: WorkloadCategoryInput,
  actor: ActorContext,
  context: WorkContext,
  id?: string,
) {
  const data = {
    code: input.code,
    name: input.name,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
  };

  return saveConfig("category", id, actor, context, data, (tx) =>
    id ? tx.workloadCategory.update({ where: { id }, data }) : tx.workloadCategory.create({ data }),
  );
}

export function saveWorkloadGroup(
  input: WorkloadGroupInput,
  actor: ActorContext,
  context: WorkContext,
  id?: string,
) {
  const data = {
    categoryId: input.categoryId,
    code: input.code,
    name: input.name,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
  };

  return saveConfig("group", id, actor, context, data, async (tx) => {
    if (!(await tx.workloadCategory.findUnique({ where: { id: data.categoryId } }))) {
      throw configNotFound();
    }
    return id
      ? tx.workloadGroup.update({ where: { id }, data })
      : tx.workloadGroup.create({ data });
  });
}

export function saveWorkloadItem(
  input: WorkloadItemInput,
  actor: ActorContext,
  context: WorkContext,
  id?: string,
) {
  const data = {
    groupId: input.groupId,
    code: input.code,
    name: input.name,
    description: input.description ?? null,
    unitName: input.unitName,
    scorePerUnit: input.scorePerUnit,
    minEvidenceCount: input.minEvidenceCount,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
  };

  return saveConfig("item", id, actor, context, data, async (tx) => {
    if (!(await tx.workloadGroup.findUnique({ where: { id: data.groupId } }))) {
      throw configNotFound();
    }
    return id ? tx.workloadItem.update({ where: { id }, data }) : tx.workloadItem.create({ data });
  });
}

export function saveWorkloadPeriod(
  input: WorkloadPeriodInput,
  actor: ActorContext,
  context: WorkContext,
  id?: string,
) {
  const data = {
    code: input.code,
    name: input.name,
    fiscalYearId: input.fiscalYearId,
    startDate: input.startDate,
    endDate: input.endDate,
  };
  const changes = {
    ...data,
    startDate: data.startDate.toISOString(),
    endDate: data.endDate.toISOString(),
  };

  return saveConfig("period", id, actor, context, changes, async (tx) => {
    if (data.endDate < data.startDate) {
      throw invalid("INVALID_DATE_RANGE", "วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น");
    }
    const year = await requireOpenFiscalYear(tx, data.fiscalYearId);
    if (data.startDate < year.startDate || data.endDate > year.endDate) {
      throw invalid("PERIOD_OUTSIDE_FISCAL_YEAR", "ช่วงรอบประเมินต้องอยู่ภายในปีงบประมาณ");
    }
    if (!id) return tx.workloadPeriod.create({ data });

    // Exclusive lock: no record can join the period while its dates move.
    await tx.$queryRaw`SELECT id FROM workload_periods WHERE id = ${id}::uuid FOR UPDATE`;
    if (!(await tx.workloadPeriod.findUnique({ where: { id } }))) throw configNotFound();
    const stranded = await tx.workloadRecord.count({
      where: {
        periodId: id,
        status: { not: "CANCELLED" },
        OR: [{ activityDate: { lt: data.startDate } }, { activityDate: { gt: data.endDate } }],
      },
    });
    if (stranded > 0) {
      throw conflict("PERIOD_HAS_RECORDS_OUTSIDE", `มีบันทึกภาระงาน ${stranded} รายการอยู่นอกช่วงวันที่ใหม่`);
    }
    return tx.workloadPeriod.update({ where: { id }, data });
  });
}

export async function setWorkloadPeriodStatus(
  periodId: string,
  status: WorkloadPeriodStatus,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireOrganizationWide(context, PERMISSION);

  await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM workload_periods WHERE id = ${periodId}::uuid FOR UPDATE`;
    const period = await tx.workloadPeriod.findUnique({ where: { id: periodId } });
    if (!period) throw configNotFound();
    if (!PERIOD_TRANSITIONS[period.status].includes(status)) {
      throw conflict("INVALID_STATUS_CHANGE", "ไม่สามารถเปลี่ยนเป็นสถานะนี้ได้");
    }
    if (status === "OPEN") await requireOpenFiscalYear(tx, period.fiscalYearId);

    await tx.workloadPeriod.update({ where: { id: periodId }, data: { status } });
    await auditRecord(tx, actor, "workload.period.status_changed", "workload_period", periodId, {
      from: period.status,
      to: status,
    });
  });
}

const ordering = [{ sortOrder: "asc" }, { code: "asc" }] as const;

export function listWorkloadHierarchy() {
  return prisma.workloadCategory.findMany({
    orderBy: [...ordering],
    include: {
      groups: { orderBy: [...ordering], include: { items: { orderBy: [...ordering] } } },
    },
  });
}

/** Items a new record may use: active at every level of the hierarchy. */
export async function listSelectableItems() {
  const items = await prisma.workloadItem.findMany({
    where: { isActive: true, group: { isActive: true, category: { isActive: true } } },
    include: { group: { include: { category: true } } },
    orderBy: [
      { group: { category: { sortOrder: "asc" } } },
      { group: { sortOrder: "asc" } },
      { sortOrder: "asc" },
      { code: "asc" },
    ],
  });

  return items.map((item) => ({
    id: item.id,
    name: item.name,
    groupName: item.group.name,
    categoryName: item.group.category.name,
    unitName: item.unitName,
    scorePerUnit: item.scorePerUnit.toFixed(2),
    minEvidenceCount: item.minEvidenceCount,
  }));
}

export function listWorkloadPeriods(where: Prisma.WorkloadPeriodWhereInput = {}) {
  return prisma.workloadPeriod.findMany({
    where,
    orderBy: [{ startDate: "desc" }, { code: "asc" }],
    include: { fiscalYear: { select: { year: true } }, _count: { select: { records: true } } },
  });
}
