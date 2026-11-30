/** KPI targets, and the lock shared by everything that changes a target. */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { PermissionCode } from "@/modules/identity/permissions";
import type { ActorContext } from "@/modules/identity/user-service";
import { canActOnTarget, visibleTargetWhere } from "@/modules/kpi/access";
import { isWarningValid } from "@/modules/kpi/rules";
import {
  auditRecord,
  changedFields,
  orDuplicate,
  requireActiveDepartment,
  requireOpenFiscalYear,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import {
  conflict,
  invalid,
  missing,
  outOfScope,
  requireCan,
} from "@/modules/work-management/errors";

const MANAGE = "kpi.targets.manage";
const DECIMAL = /^\d{1,12}(\.\d{1,2})?$/;

export interface TargetValues {
  targetValue: string;
  warningValue?: string;
  note?: string;
}

/** What a target is about is chosen once; editing changes the values only. */
export interface TargetInput extends TargetValues {
  definitionId?: string;
  periodId?: string;
  /** Absent means the whole organisation. */
  departmentId?: string;
}

export const targetNotFound = () => missing("TARGET_NOT_FOUND", "ไม่พบค่าเป้าหมาย KPI");

export const resultConfirmed = () =>
  conflict("RESULT_CONFIRMED", "ผลของเป้าหมายนี้ยืนยันแล้ว ต้องเปิดกลับก่อนจึงจะแก้ไขได้");

const requireAuthority = (
  context: WorkContext,
  permission: PermissionCode,
  departmentId: string | null,
): void => {
  if (!canActOnTarget(context, permission, departmentId)) {
    throw outOfScope(
      departmentId ? "เป้าหมายนี้อยู่นอกขอบเขตข้อมูลของคุณ" : "เป้าหมายระดับองค์กรต้องใช้ขอบเขตข้อมูลทั้งระบบ",
    );
  }
};

export function requireDecimal(value: string): string {
  if (!DECIMAL.test(value)) {
    throw invalid("INVALID_VALUE", "ค่าต้องเป็นตัวเลขไม่ติดลบ ทศนิยมไม่เกิน 2 ตำแหน่ง");
  }
  return value;
}

export type LockedTarget = Prisma.KpiTargetGetPayload<{
  include: { definition: true; period: true; report: true };
}>;

/** One relation at a time: a transaction has a single connection. */
async function loadLockedTarget(tx: Tx, targetId: string): Promise<LockedTarget | null> {
  const target = await tx.kpiTarget.findUnique({ where: { id: targetId } });
  if (!target) return null;

  const definition = await tx.kpiDefinition.findUniqueOrThrow({
    where: { id: target.definitionId },
  });
  const period = await tx.kpiPeriod.findUniqueOrThrow({ where: { id: target.periodId } });
  const report = await tx.kpiReport.findUnique({ where: { targetId } });

  return { ...target, definition, period, report };
}

/**
 * Locks one target, so recording, confirming, reopening and editing it run one
 * at a time, and requires the fiscal year to be open.
 */
export async function withLockedTarget<T>(
  targetId: string,
  permission: PermissionCode,
  context: WorkContext,
  run: (tx: Tx, target: LockedTarget) => Promise<T>,
): Promise<T> {
  requireCan(context, permission);

  return transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM kpi_targets WHERE id = ${targetId}::uuid FOR UPDATE`;
    const target = await loadLockedTarget(tx, targetId);
    if (!target) throw targetNotFound();
    // Someone who can neither see nor act on a target learns nothing about it.
    const visible = await tx.kpiTarget.count({
      where: { AND: [{ id: targetId }, visibleTargetWhere(context)] },
    });
    if (!visible && !canActOnTarget(context, permission, target.departmentId)) {
      throw targetNotFound();
    }
    requireAuthority(context, permission, target.departmentId);
    await tx.$queryRaw`SELECT id FROM kpi_periods WHERE id = ${target.periodId}::uuid FOR SHARE`;
    await requireOpenFiscalYear(tx, target.period.fiscalYearId);

    return run(tx, target);
  });
}

function values(input: TargetValues, direction: LockedTarget["definition"]["direction"]) {
  const targetValue = requireDecimal(input.targetValue);
  const warningValue = input.warningValue ? requireDecimal(input.warningValue) : null;
  if (!isWarningValid(direction, targetValue, warningValue)) {
    throw invalid(
      "INVALID_WARNING",
      direction === "HIGHER_IS_BETTER" ? "ค่าเตือนต้องต่ำกว่าค่าเป้าหมาย" : "ค่าเตือนต้องสูงกว่าค่าเป้าหมาย",
    );
  }
  return { targetValue, warningValue, note: input.note ?? null };
}

const periodClosed = () => conflict("PERIOD_CLOSED", "รอบนี้ปิดแล้ว จึงกำหนดหรือแก้ค่าเป้าหมายไม่ได้");

/** Creates a target, or changes the values of an existing one. */
export async function saveTarget(
  input: TargetInput,
  actor: ActorContext,
  context: WorkContext,
  targetId?: string,
): Promise<string> {
  requireCan(context, MANAGE);

  if (targetId) {
    return withLockedTarget(targetId, MANAGE, context, async (tx, target) => {
      if (target.period.status === "CLOSED") throw periodClosed();
      if (target.report?.status === "CONFIRMED") throw resultConfirmed();
      const data = values(input, target.definition.direction);
      await tx.kpiTarget.update({ where: { id: targetId }, data });
      await auditRecord(
        tx,
        actor,
        "kpi.target.updated",
        "kpi_target",
        targetId,
        changedFields(target, data),
      );
      return targetId;
    });
  }

  const departmentId = input.departmentId ?? null;
  const { definitionId, periodId } = input;
  if (!definitionId || !periodId) {
    throw invalid("TARGET_INCOMPLETE", "กรุณาเลือกตัวชี้วัดและรอบรายงาน");
  }
  requireAuthority(context, MANAGE, departmentId);

  return orDuplicate("DUPLICATE_TARGET", "มีค่าเป้าหมายของตัวชี้วัดนี้ในรอบและหน่วยงานนี้แล้ว", () =>
    transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM kpi_periods WHERE id = ${periodId}::uuid FOR SHARE`;
      const definition = await tx.kpiDefinition.findUnique({ where: { id: definitionId } });
      const period = await tx.kpiPeriod.findUnique({ where: { id: periodId } });
      if (!definition?.isActive) {
        throw conflict("DEFINITION_UNAVAILABLE", "ไม่พบตัวชี้วัด หรือถูกปิดใช้งานแล้ว");
      }
      if (!period) throw invalid("PERIOD_NOT_FOUND", "ไม่พบรอบรายงาน KPI");
      await requireOpenFiscalYear(tx, period.fiscalYearId);
      if (period.status === "CLOSED") throw periodClosed();
      if (departmentId) await requireActiveDepartment(tx, departmentId);

      const target = await tx.kpiTarget.create({
        data: {
          ...values(input, definition.direction),
          definitionId: definition.id,
          periodId: period.id,
          departmentId,
          createdById: actor.actorUserId,
        },
      });
      await auditRecord(tx, actor, "kpi.target.created", "kpi_target", target.id, {
        definition: definition.code,
        period: period.code,
        targetValue: input.targetValue,
      });
      return target.id;
    }),
  );
}
