/** KPI categories, definitions and reporting periods: central settings. */
import "server-only";
import type { KpiDataSource, KpiDirection, KpiPeriodStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  auditRecord,
  changedFields,
  orDuplicate,
  requireOpenFiscalYear,
  requireOrganizationWide,
  transaction,
  type Tx,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { conflict, invalid, missing } from "@/modules/work-management/errors";

const CONFIG = "kpi.config.manage";

const duplicate = <T>(run: () => Promise<T>) =>
  orDuplicate("DUPLICATE_CODE", "รหัสนี้ถูกใช้งานแล้ว", run);

export interface KpiCategoryInput {
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface KpiDefinitionInput {
  code: string;
  name: string;
  description?: string;
  categoryId: string;
  unitName: string;
  direction: KpiDirection;
  dataSource: KpiDataSource;
  isActive: boolean;
}

export interface KpiPeriodInput {
  code: string;
  name: string;
  fiscalYearId: string;
  startDate: Date;
  endDate: Date;
}

export async function saveKpiCategory(
  input: KpiCategoryInput,
  actor: ActorContext,
  context: WorkContext,
  id?: string,
): Promise<string> {
  requireOrganizationWide(context, CONFIG);

  return duplicate(() =>
    transaction(async (tx) => {
      const row = id
        ? await tx.kpiCategory.update({ where: { id }, data: input })
        : await tx.kpiCategory.create({ data: input });
      await auditRecord(tx, actor, "kpi.category.saved", "kpi_category", row.id, { ...input });
      return row.id;
    }),
  );
}

export async function saveKpiDefinition(
  input: KpiDefinitionInput,
  actor: ActorContext,
  context: WorkContext,
  id?: string,
): Promise<string> {
  requireOrganizationWide(context, CONFIG);

  return duplicate(() =>
    transaction(async (tx) => {
      if (!(await tx.kpiCategory.findUnique({ where: { id: input.categoryId } }))) {
        throw invalid("CATEGORY_NOT_FOUND", "ไม่พบหมวดตัวชี้วัดที่เลือก");
      }
      const data = { ...input, description: input.description ?? null };
      if (id) {
        await tx.$queryRaw`SELECT id FROM kpi_definitions WHERE id = ${id}::uuid FOR UPDATE`;
        const before = await tx.kpiDefinition.findUnique({
          where: { id },
          include: { _count: { select: { targets: true } } },
        });
        if (!before) throw missing("DEFINITION_NOT_FOUND", "ไม่พบตัวชี้วัด");
        const meaningChanged =
          before.direction !== input.direction || before.dataSource !== input.dataSource;
        if (meaningChanged && before._count.targets > 0) {
          throw conflict("DEFINITION_IN_USE", "ตัวชี้วัดมีค่าเป้าหมายแล้ว จึงเปลี่ยนทิศทางหรือแหล่งข้อมูลไม่ได้");
        }
        await tx.kpiDefinition.update({ where: { id }, data });
        await auditRecord(
          tx,
          actor,
          "kpi.definition.updated",
          "kpi_definition",
          id,
          changedFields(before, data),
        );
        return id;
      }
      const row = await tx.kpiDefinition.create({ data });
      await auditRecord(tx, actor, "kpi.definition.created", "kpi_definition", row.id, {
        code: row.code,
      });
      return row.id;
    }),
  );
}

async function requirePeriodInYear(tx: Tx, input: KpiPeriodInput): Promise<void> {
  if (input.endDate < input.startDate) {
    throw invalid("INVALID_DATE_RANGE", "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม");
  }
  const year = await requireOpenFiscalYear(tx, input.fiscalYearId);
  if (input.startDate < year.startDate || input.endDate > year.endDate) {
    throw invalid("PERIOD_OUTSIDE_YEAR", "ช่วงของรอบต้องอยู่ในปีงบประมาณที่เลือก");
  }
}

export async function saveKpiPeriod(
  input: KpiPeriodInput,
  actor: ActorContext,
  context: WorkContext,
  id?: string,
): Promise<string> {
  requireOrganizationWide(context, CONFIG);

  return duplicate(() =>
    transaction(async (tx) => {
      await requirePeriodInYear(tx, input);
      if (!id) {
        const row = await tx.kpiPeriod.create({ data: input });
        await auditRecord(tx, actor, "kpi.period.created", "kpi_period", row.id, {
          code: row.code,
        });
        return row.id;
      }

      await tx.$queryRaw`SELECT id FROM kpi_periods WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.kpiPeriod.findUnique({ where: { id } });
      if (!before) throw missing("PERIOD_NOT_FOUND", "ไม่พบรอบรายงาน KPI");
      await requireOpenFiscalYear(tx, before.fiscalYearId);
      const moved =
        before.fiscalYearId !== input.fiscalYearId ||
        before.startDate.getTime() !== input.startDate.getTime() ||
        before.endDate.getTime() !== input.endDate.getTime();
      const confirmed = await tx.kpiReport.count({
        where: { status: "CONFIRMED", target: { periodId: id } },
      });
      if (moved && confirmed > 0) {
        throw conflict("PERIOD_HAS_RESULTS", "รอบนี้มีผลที่ยืนยันแล้ว จึงเปลี่ยนช่วงเวลาไม่ได้");
      }
      await tx.kpiPeriod.update({ where: { id }, data: input });
      await auditRecord(
        tx,
        actor,
        "kpi.period.updated",
        "kpi_period",
        id,
        changedFields(before, { ...input }),
      );
      return id;
    }),
  );
}

const PERIOD_FLOW: Readonly<Record<KpiPeriodStatus, readonly KpiPeriodStatus[]>> = {
  DRAFT: ["OPEN"],
  OPEN: ["CLOSED"],
  CLOSED: ["OPEN"],
};

export async function setKpiPeriodStatus(
  id: string,
  status: KpiPeriodStatus,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireOrganizationWide(context, CONFIG);

  await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM kpi_periods WHERE id = ${id}::uuid FOR UPDATE`;
    const period = await tx.kpiPeriod.findUnique({ where: { id } });
    if (!period) throw missing("PERIOD_NOT_FOUND", "ไม่พบรอบรายงาน KPI");
    await requireOpenFiscalYear(tx, period.fiscalYearId);
    if (!PERIOD_FLOW[period.status].includes(status)) {
      throw conflict("INVALID_STATUS_CHANGE", "เปลี่ยนสถานะรอบตามลำดับนี้ไม่ได้");
    }
    await tx.kpiPeriod.update({ where: { id }, data: { status } });
    await auditRecord(tx, actor, "kpi.period.status_changed", "kpi_period", id, {
      before: period.status,
      after: status,
    });
  });
}

export function listKpiCategories() {
  return prisma.kpiCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { code: "asc" }] });
}

export function listKpiDefinitions() {
  return prisma.kpiDefinition.findMany({
    include: { category: true, _count: { select: { targets: true } } },
    orderBy: [{ category: { sortOrder: "asc" } }, { code: "asc" }],
  });
}

export function listKpiPeriods(fiscalYearId?: string) {
  return prisma.kpiPeriod.findMany({
    where: fiscalYearId ? { fiscalYearId } : {},
    include: { fiscalYear: { select: { year: true, isClosed: true } } },
    orderBy: [{ startDate: "desc" }, { code: "asc" }],
  });
}
