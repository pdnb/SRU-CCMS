import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import { writeAudit } from "@/modules/identity/audit-service";
import type { PermissionCode } from "@/modules/identity/permissions";
import type { ActorContext } from "@/modules/identity/user-service";
import { scopeFor, type WorkContext } from "@/modules/work-management/access";
import { invalid } from "@/modules/work-management/errors";
import { userName } from "@/modules/work-management/task-query-service";
import type { Tx } from "@/modules/work-management/task-transaction";

/** Database form of `canViewUnitRecords`, shared by plans and projects. */
export function unitRecordWhere(
  context: WorkContext,
  permission: PermissionCode,
): { departmentId?: { in: string[] } } {
  const scope = scopeFor(context, permission);
  if (scope === "ALL") return {};
  return { departmentId: { in: scope === null ? [] : [...context.departmentIds] } };
}

export async function assertActiveDepartment(tx: Tx, departmentId: string): Promise<void> {
  const department = await tx.department.findUnique({ where: { id: departmentId } });
  if (!department) throw invalid("DEPARTMENT_NOT_FOUND", "ไม่พบหน่วยงานที่เลือก");
  if (!department.isActive) {
    throw invalid("DEPARTMENT_INACTIVE", "หน่วยงานที่เลือกถูกปิดใช้งานแล้ว");
  }
}

export async function writeRecordAudit(
  tx: Tx,
  actor: ActorContext,
  action: string,
  entityType: "work_plan" | "project",
  entityId: string,
  changes: Prisma.InputJsonValue,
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

const ACTIVITY_LABELS: Readonly<Record<string, string>> = {
  "work.plan.created": "สร้างแผนงาน",
  "work.plan.updated": "แก้ไขข้อมูลแผนงาน",
  "work.plan.status_changed": "เปลี่ยนสถานะแผนงาน",
  "work.project.created": "สร้างโครงการ",
  "work.project.updated": "แก้ไขข้อมูลโครงการ",
  "work.project.status_changed": "เปลี่ยนสถานะโครงการ",
  "work.project.objective_updated": "แก้ไขวัตถุประสงค์",
  "work.project.milestone_added": "เพิ่มเป้าหมายโครงการ",
  "work.project.milestone_updated": "ปรับปรุงเป้าหมายโครงการ",
  "work.project.milestone_removed": "ลบเป้าหมายโครงการ",
  "work.project.result_saved": "บันทึกผลโครงการ",
};

export async function listRecordActivity(entityType: "work_plan" | "project", entityId: string) {
  const rows = await prisma.auditLog.findMany({
    where: { entityType, entityId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 200,
    include: { actor: userName },
  });

  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    label: ACTIVITY_LABELS[row.action] ?? row.action,
    changes: row.changes,
    actorName: row.actor ? displayNameOf(row.actor) : "ระบบ",
    at: row.createdAt,
  }));
}
