/** Recording, confirming and reopening KPI results. */
import "server-only";
import { todayInBangkok } from "@/lib/datetime/date-only";
import type { ActorContext } from "@/modules/identity/user-service";
import { liveFigure } from "@/modules/kpi/evaluation";
import {
  requireDecimal,
  resultConfirmed,
  withLockedTarget,
  type LockedTarget,
} from "@/modules/kpi/target-service";
import { auditRecord } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, requireText } from "@/modules/work-management/errors";

const RECORD = "kpi.results.record";
const CONFIRM = "kpi.results.confirm";

function requireStarted(target: LockedTarget, today: Date): void {
  if (target.period.status === "DRAFT") {
    throw conflict("PERIOD_NOT_OPEN", "รอบนี้ยังไม่เปิดใช้งาน");
  }
  if (today < target.period.startDate) {
    throw conflict("PERIOD_NOT_STARTED", "รอบนี้ยังไม่เริ่ม");
  }
}

export async function recordResult(
  targetId: string,
  input: { actualValue: string; note?: string },
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedTarget(targetId, RECORD, context, async (tx, target) => {
    if (target.definition.dataSource !== "MANUAL") {
      throw conflict("AUTOMATIC_KPI", "ตัวชี้วัดนี้คำนวณจากข้อมูลในระบบ จึงกรอกค่าเองไม่ได้");
    }
    if (target.report?.status === "CONFIRMED") throw resultConfirmed();
    requireStarted(target, todayInBangkok(now));

    const data = {
      actualValue: requireDecimal(input.actualValue),
      note: input.note ?? null,
      recordedById: actor.actorUserId,
    };
    await tx.kpiReport.upsert({
      where: { targetId },
      create: { targetId, ...data },
      update: data,
    });
    await auditRecord(tx, actor, "kpi.result.recorded", "kpi_target", targetId, {
      actualValue: data.actualValue,
    });
  });
}

/** Freezes the figure as it is at this moment; automatic ones are recalculated. */
export async function confirmResult(
  targetId: string,
  actor: ActorContext,
  context: WorkContext,
  now: Date = new Date(),
): Promise<void> {
  await withLockedTarget(targetId, CONFIRM, context, async (tx, target) => {
    if (target.report?.status === "CONFIRMED") throw resultConfirmed();
    const today = todayInBangkok(now);
    requireStarted(target, today);

    const manual = target.definition.dataSource === "MANUAL";
    const figure = manual
      ? {
          value: target.report?.actualValue.toFixed(2) ?? null,
          numerator: null,
          denominator: null,
        }
      : await liveFigure(target, today);
    if (figure.value === null) {
      throw conflict("NO_DATA", "ยังไม่มีข้อมูลสำหรับยืนยันผล");
    }

    const data = {
      status: "CONFIRMED" as const,
      actualValue: figure.value,
      numerator: figure.numerator,
      denominator: figure.denominator,
      confirmedById: actor.actorUserId,
      confirmedAt: now,
    };
    await tx.kpiReport.upsert({
      where: { targetId },
      create: { targetId, recordedById: actor.actorUserId, ...data },
      update: data,
    });
    await auditRecord(tx, actor, "kpi.result.confirmed", "kpi_target", targetId, {
      actualValue: figure.value,
      numerator: figure.numerator,
      denominator: figure.denominator,
    });
  });
}

export async function reopenResult(
  targetId: string,
  reason: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  await withLockedTarget(targetId, CONFIRM, context, async (tx, target) => {
    if (target.report?.status !== "CONFIRMED") {
      throw conflict("RESULT_NOT_CONFIRMED", "ผลนี้ยังไม่ได้ยืนยัน");
    }
    const note = requireText(reason, "REASON_REQUIRED", "กรุณาระบุเหตุผลการเปิดกลับ");
    await tx.kpiReport.update({
      where: { targetId },
      data: { status: "DRAFT", confirmedById: null, confirmedAt: null },
    });
    // The audit entry keeps the figure that had been confirmed.
    await auditRecord(tx, actor, "kpi.result.reopened", "kpi_target", targetId, {
      reason: note,
      confirmedValue: target.report.actualValue.toFixed(2),
    });
  });
}
