/** Numbering, auditing and authority checks shared by the Phase 5 modules. */
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getFiscalYear } from "@/lib/datetime/fiscal-year";
import { prisma } from "@/lib/db/prisma";
import { isUniqueError } from "@/lib/db/errors";
import { writeAudit } from "@/modules/identity/audit-service";
import type { PermissionCode } from "@/modules/identity/permissions";
import type { ActorContext } from "@/modules/identity/user-service";
import { can, canManageUnit, scopeFor, type WorkContext } from "@/modules/work-management/access";
import { conflict, outOfScope, requireCan } from "@/modules/work-management/errors";

export type Tx = Prisma.TransactionClient;

export const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

export const transaction = <T>(run: (tx: Tx) => Promise<T>): Promise<T> =>
  prisma.$transaction(run, { maxWait: 10_000, timeout: 15_000 });

/** `PREFIX-<fiscal year BE>-NNNNNN` from an atomically incremented counter. */
export async function nextDocumentNumber(tx: Tx, prefix: string, now: Date): Promise<string> {
  const year = getFiscalYear(now).beYear;
  const [row] = await tx.$queryRaw<Array<{ last_value: number }>>`
    INSERT INTO document_number_sequences (prefix, fiscal_year, last_value)
    VALUES (${prefix}, ${year}, 1)
    ON CONFLICT (prefix, fiscal_year)
    DO UPDATE SET last_value = document_number_sequences.last_value + 1
    RETURNING last_value`;

  return `${prefix}-${year}-${String(row!.last_value).padStart(6, "0")}`;
}

export async function auditRecord(
  tx: Tx,
  actor: ActorContext,
  action: string,
  entityType: string,
  entityId: string,
  changes?: Prisma.InputJsonValue,
): Promise<void> {
  await writeAudit(
    {
      actorUserId: actor.actorUserId,
      action,
      entityType,
      entityId,
      changes,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
    },
    tx,
  );
}

/** Central settings affect everyone, so they need organisation-wide scope. */
export function requireOrganizationWide(context: WorkContext, permission: PermissionCode): void {
  requireCan(context, permission);
  if (scopeFor(context, permission) !== "ALL") {
    throw outOfScope("การตั้งค่ากลางต้องใช้ขอบเขตข้อมูลทั้งระบบ");
  }
}

/** Authority over records owned by a department (they belong to no team). */
export function canActOnDepartment(
  context: WorkContext,
  permission: PermissionCode,
  departmentId: string,
): boolean {
  return canManageUnit(context, permission, { departmentId, teamId: null });
}

export function requireDepartmentAuthority(
  context: WorkContext,
  permission: PermissionCode,
  departmentId: string,
): void {
  requireCan(context, permission);
  if (!canActOnDepartment(context, permission, departmentId))
    throw outOfScope("อยู่นอกขอบเขตข้อมูลของคุณ");
}

/** Turns a unique-index violation into a message the user can act on. */
export async function orDuplicate<T>(
  code: string,
  message: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isUniqueError(error)) throw conflict(code, message);
    throw error;
  }
}

/** Field-level audit detail; empty when nothing changed. */
export function changedFields<T extends Record<string, unknown>>(
  before: Record<string, unknown>,
  next: T,
): Record<string, { before: string | null; after: string | null }> {
  const text = (value: unknown): string | null => {
    if (value === null || value === undefined) return null;
    return value instanceof Date ? value.toISOString() : String(value);
  };

  return Object.fromEntries(
    Object.keys(next)
      .filter((key) => text(before[key]) !== text(next[key]))
      .map((key) => [key, { before: text(before[key]), after: text(next[key]) }]),
  );
}

export async function requireActiveDepartment(tx: Tx, departmentId: string): Promise<void> {
  const department = await tx.department.findUnique({ where: { id: departmentId } });
  if (!department?.isActive) {
    throw conflict("DEPARTMENT_UNAVAILABLE", "ไม่พบหน่วยงานที่เลือก หรือถูกปิดใช้งานแล้ว");
  }
}

export async function requireActivePersonnel(tx: Tx, personnelId: string): Promise<void> {
  const person = await tx.personnel.findUnique({ where: { id: personnelId } });
  if (person?.status !== "ACTIVE") {
    throw conflict("PERSONNEL_NOT_ACTIVE", "เลือกได้เฉพาะบุคลากรที่อยู่ในสถานะปฏิบัติงาน");
  }
}

/**
 * Rooms and systems belong to a department. People without a covering scope
 * still reach the ones they are personally responsible for.
 */
export function canReachOwned(
  context: WorkContext,
  permission: PermissionCode,
  departmentId: string,
  ownerPersonnelId: string | null,
): boolean {
  if (!can(context, permission)) return false;
  if (context.personnelId !== null && ownerPersonnelId === context.personnelId) return true;
  return canActOnDepartment(context, permission, departmentId);
}

/** Database form of `canReachOwned`: `null` means no restriction. */
export function reachableDepartmentFilter(
  context: WorkContext,
  permission: PermissionCode,
): { departmentIds: string[]; personnelId: string } | null | "none" {
  if (!can(context, permission)) return "none";
  const scope = scopeFor(context, permission);
  if (scope === "ALL") return null;

  return {
    departmentIds: scope === "DEPARTMENT" ? [...context.departmentIds] : [],
    personnelId: context.personnelId ?? NO_MATCH_ID,
  };
}

/** Shared lock: the year cannot be closed while a change is being made. */
export async function requireOpenFiscalYear(tx: Tx, fiscalYearId: string) {
  await tx.$queryRaw`SELECT id FROM fiscal_years WHERE id = ${fiscalYearId}::uuid FOR SHARE`;
  const year = await tx.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!year) throw conflict("FISCAL_YEAR_NOT_FOUND", "ไม่พบปีงบประมาณที่เลือก");
  if (year.isClosed) {
    throw conflict("FISCAL_YEAR_CLOSED", "ปีงบประมาณนี้ปิดแล้ว จึงเปลี่ยนแปลงข้อมูลไม่ได้");
  }
  return year;
}
