import "server-only";
import type { TicketPriority } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  auditRecord,
  changedFields,
  orDuplicate,
  requireActiveDepartment,
  requireOrganizationWide,
  transaction,
} from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { invalid, missing } from "@/modules/work-management/errors";

export interface TicketCategoryInput {
  code: string;
  name: string;
  description?: string;
  departmentId: string;
  teamId?: string;
  isActive: boolean;
}

export async function saveTicketCategory(
  id: string | null,
  input: TicketCategoryInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireOrganizationWide(context, "helpdesk.config.manage");
  const data = {
    ...input,
    description: input.description ?? null,
    teamId: input.teamId ?? null,
  };

  return orDuplicate("DUPLICATE_CODE", "รหัสหมวดหมู่นี้ถูกใช้แล้ว", () =>
    transaction(async (tx) => {
      const previous = id ? await tx.ticketCategory.findUnique({ where: { id } }) : null;
      if (id && !previous) throw missing("CATEGORY_NOT_FOUND", "ไม่พบหมวดหมู่");
      if (data.departmentId !== previous?.departmentId) {
        await requireActiveDepartment(tx, data.departmentId);
      }
      if (data.teamId) {
        const team = await tx.team.findUnique({ where: { id: data.teamId } });
        if (team?.departmentId !== data.departmentId) {
          throw invalid("TEAM_DEPARTMENT_MISMATCH", "ทีมต้องอยู่ในหน่วยงานผู้รับเรื่อง");
        }
      }

      const saved = id
        ? await tx.ticketCategory.update({ where: { id }, data })
        : await tx.ticketCategory.create({ data });
      await auditRecord(
        tx,
        actor,
        id ? "helpdesk.category.updated" : "helpdesk.category.created",
        "ticket_category",
        saved.id,
        previous ? changedFields(previous, data) : data,
      );
      return saved.id;
    }),
  );
}

export interface SlaPolicyInput {
  name: string;
  priority: TicketPriority;
  categoryId?: string;
  responseMinutes: number;
  resolutionMinutes: number;
  isActive: boolean;
}

export async function saveSlaPolicy(
  id: string | null,
  input: SlaPolicyInput,
  actor: ActorContext,
  context: WorkContext,
): Promise<string> {
  requireOrganizationWide(context, "helpdesk.config.manage");
  if (input.responseMinutes <= 0 || input.resolutionMinutes < input.responseMinutes) {
    throw invalid("INVALID_SLA", "เวลาแก้ไขต้องไม่น้อยกว่าเวลาตอบสนอง และมากกว่า 0");
  }
  const data = { ...input, categoryId: input.categoryId ?? null };

  return orDuplicate("SLA_DUPLICATE", "มีนโยบายที่เปิดใช้งานสำหรับความสำคัญและหมวดหมู่นี้แล้ว", () =>
    transaction(async (tx) => {
      const previous = id ? await tx.slaPolicy.findUnique({ where: { id } }) : null;
      if (id && !previous) throw missing("SLA_NOT_FOUND", "ไม่พบนโยบาย SLA");

      const saved = id
        ? await tx.slaPolicy.update({ where: { id }, data })
        : await tx.slaPolicy.create({ data });
      await auditRecord(
        tx,
        actor,
        id ? "helpdesk.sla.updated" : "helpdesk.sla.created",
        "sla_policy",
        saved.id,
        previous ? changedFields(previous, data) : data,
      );
      return saved.id;
    }),
  );
}

export function listTicketCategories(activeOnly = false) {
  return prisma.ticketCategory.findMany({
    where: activeOnly ? { isActive: true } : {},
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: { department: { select: { name: true } }, team: { select: { name: true } } },
  });
}

export function listSlaPolicies() {
  return prisma.slaPolicy.findMany({
    orderBy: [{ categoryId: { sort: "asc", nulls: "first" } }, { priority: "desc" }, { id: "asc" }],
    include: { category: { select: { name: true } } },
  });
}
