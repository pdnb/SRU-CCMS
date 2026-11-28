import "server-only";
import { prisma } from "@/lib/db/prisma";
import { isUniqueError } from "@/lib/db/errors";
import { AppError } from "@/lib/errors/app-error";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";
import {
  buildDepartmentTree,
  departmentDepth,
  departmentPathLabel,
  flattenDepartmentTree,
  wouldCreateCycle,
  type DepartmentRow,
  type DepartmentTreeNode,
} from "@/modules/organization/hierarchy";
import {
  isDepartmentInScope,
  isTeamInScope,
  scopePersonnelWhere,
  type ScopeContext,
} from "@/modules/organization/scope";
import {
  assertCanManageDepartment,
  assertOrganizationWide,
  outOfScope,
} from "@/modules/organization/scope-service";
import type {
  DepartmentCreateInput,
  DepartmentListQuery,
  DepartmentUpdateInput,
} from "@/modules/organization/schemas";

export interface DepartmentListRow {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  description: string | null;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  teamCount: number;
  personnelCount: number;
  path: string;
  depth: number;
}

export interface DepartmentListResult {
  rows: DepartmentListRow[];
  flat: DepartmentListRow[];
  tree: DepartmentTreeNode[];
}

export async function listDepartments(scope: ScopeContext): Promise<DepartmentListResult> {
  const where = scope.scope === "ALL" ? {} : { id: { in: scope.departmentIds } };

  const departments = await prisma.department.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { teams: true } } },
  });

  const ids = departments.map((department) => department.id);
  const personnelCounts = ids.length
    ? await prisma.personnelAssignment.groupBy({
        by: ["departmentId"],
        where: { departmentId: { in: ids }, endDate: null },
        _count: { _all: true },
      })
    : [];
  const personnelCountByDepartment = new Map(
    personnelCounts.map((row) => [row.departmentId, row._count._all]),
  );

  // Path labels need all departments, including ancestors outside the scope.
  const allForPaths =
    scope.scope === "ALL"
      ? departments
      : await prisma.department.findMany({ select: { id: true, name: true, parentId: true } });

  const baseRows: DepartmentRow[] = departments.map((department) => ({
    id: department.id,
    code: department.code,
    name: department.name,
    parentId: department.parentId,
    sortOrder: department.sortOrder,
    isActive: department.isActive,
  }));

  const tree = buildDepartmentTree(baseRows);
  const flatTree = flattenDepartmentTree(tree);

  const rows: DepartmentListRow[] = departments.map((department) => ({
    id: department.id,
    code: department.code,
    name: department.name,
    shortName: department.shortName,
    description: department.description,
    parentId: department.parentId,
    sortOrder: department.sortOrder,
    isActive: department.isActive,
    teamCount: department._count.teams,
    personnelCount: personnelCountByDepartment.get(department.id) ?? 0,
    path: departmentPathLabel(department.id, allForPaths),
    depth: departmentDepth(department.id, allForPaths),
  }));

  const rowById = new Map(rows.map((row) => [row.id, row]));
  const flat = flatTree
    .map((node) => rowById.get(node.id))
    .filter((row): row is DepartmentListRow => Boolean(row));

  return { rows, flat, tree };
}

/**
 * Filtered, sorted and paginated view of the hierarchy. Paths and depth need the
 * whole (small) tree, so paging is applied after the server builds it.
 */
export async function queryDepartments(scope: ScopeContext, query: DepartmentListQuery) {
  const needle = query.q?.toLocaleLowerCase("th");
  const { flat } = await listDepartments(scope);

  const matches = flat.filter((row) => {
    if (query.status !== "ALL" && row.isActive !== (query.status === "ACTIVE")) return false;
    if (!needle) return true;
    return [row.code, row.name, row.shortName ?? ""].some((value) =>
      value.toLocaleLowerCase("th").includes(needle),
    );
  });

  const sortKey = query.sort;
  if (sortKey !== "tree") {
    matches.sort((a, b) => a[sortKey].localeCompare(b[sortKey], "th"));
  }
  if (query.order === "desc") matches.reverse();

  const offset = (query.page - 1) * query.pageSize;

  return {
    rows: matches.slice(offset, offset + query.pageSize),
    total: matches.length,
    page: query.page,
    totalPages: Math.max(1, Math.ceil(matches.length / query.pageSize)),
  };
}

export async function listDepartmentOptions(scope: ScopeContext) {
  const where = scope.scope === "ALL" ? {} : { id: { in: scope.departmentIds } };
  return prisma.department.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, code: true, name: true, parentId: true, isActive: true },
  });
}

export async function getDepartmentDetail(departmentId: string, scope: ScopeContext) {
  const department = await prisma.department.findUnique({
    where: { id: departmentId },
    include: {
      parent: { select: { id: true, code: true, name: true } },
      children: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
      teams: { orderBy: { name: "asc" } },
      _count: { select: { assignments: true } },
    },
  });

  if (!department) {
    throw new AppError("ไม่พบหน่วยงานที่ระบุ", { code: "DEPARTMENT_NOT_FOUND", httpStatus: 404 });
  }

  if (!isDepartmentInScope(scope, department.id)) {
    throw new AppError("คุณไม่มีสิทธิ์เข้าถึงหน่วยงานนี้", {
      code: "OUT_OF_SCOPE",
      httpStatus: 403,
    });
  }

  const currentPersonnel = await prisma.personnelAssignment.findMany({
    where: { departmentId, endDate: null, personnel: scopePersonnelWhere(scope) },
    include: {
      personnel: { select: { id: true, displayName: true, employeeCode: true, status: true } },
      position: { select: { id: true, name: true } },
    },
    orderBy: { personnel: { displayName: "asc" } },
  });

  return {
    ...department,
    children: department.children.filter((child) => isDepartmentInScope(scope, child.id)),
    teams: department.teams.filter((team) => isTeamInScope(scope, team.departmentId, team.id)),
    currentPersonnel,
  };
}

async function assertActiveParent(parentId: string): Promise<void> {
  const parent = await prisma.department.findUnique({ where: { id: parentId } });
  if (!parent) {
    throw new AppError("ไม่พบหน่วยงานแม่ที่เลือก", { code: "PARENT_NOT_FOUND", httpStatus: 400 });
  }
  if (!parent.isActive) {
    throw new AppError("หน่วยงานแม่ที่เลือกถูกปิดใช้งานแล้ว", {
      code: "DEPARTMENT_INACTIVE",
      httpStatus: 400,
    });
  }
}

/** A department can only be closed once nothing current depends on it. */
async function assertCanDeactivate(departmentId: string): Promise<void> {
  const [personnel, teams, children] = await Promise.all([
    prisma.personnelAssignment.count({ where: { departmentId, endDate: null } }),
    prisma.team.count({ where: { departmentId, isActive: true } }),
    prisma.department.count({ where: { parentId: departmentId, isActive: true } }),
  ]);

  if (personnel + teams + children > 0) {
    throw new AppError("ไม่สามารถปิดใช้งานได้ เนื่องจากยังมีบุคลากรปัจจุบัน ทีม หรือหน่วยงานย่อยที่ใช้งานอยู่", {
      code: "DEPARTMENT_IN_USE",
      httpStatus: 400,
    });
  }
}

export async function createDepartment(
  input: DepartmentCreateInput,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<string> {
  if (input.parentId) {
    assertCanManageDepartment(scope, input.parentId);
  } else {
    assertOrganizationWide(scope, "เฉพาะผู้มีขอบเขตข้อมูลทั้งระบบจึงสร้างหน่วยงานระดับสูงสุดได้");
  }

  const existing = await prisma.department.findUnique({ where: { code: input.code } });
  if (existing) {
    throw new AppError("รหัสหน่วยงานนี้ถูกใช้งานแล้ว", {
      code: "DUPLICATE_DEPARTMENT_CODE",
      httpStatus: 409,
    });
  }

  if (input.parentId) {
    await assertActiveParent(input.parentId);
  }

  try {
    const department = await prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: {
          code: input.code,
          name: input.name,
          shortName: input.shortName,
          description: input.description,
          parentId: input.parentId,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.department.created",
          entityType: "department",
          entityId: created.id,
          changes: {
            code: created.code,
            name: created.name,
            parentId: created.parentId,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    return department.id;
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสหน่วยงานนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_DEPARTMENT_CODE",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function updateDepartment(
  input: DepartmentUpdateInput,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const existing = await prisma.department.findUnique({ where: { id: input.departmentId } });
  if (!existing) {
    throw new AppError("ไม่พบหน่วยงานที่ระบุ", { code: "DEPARTMENT_NOT_FOUND", httpStatus: 404 });
  }

  assertCanManageDepartment(scope, existing.id);

  const parentId = input.parentId ?? null;
  const isMoving = parentId !== existing.parentId;

  // A scoped administrator may only move between two units inside the scope, so a
  // department can never be pushed out of (or its own top moved out from) it.
  if (isMoving && scope.scope !== "ALL") {
    if (!parentId || !existing.parentId) {
      throw outOfScope("คุณไม่มีสิทธิ์ย้ายหน่วยงานนี้ออกจากขอบเขตข้อมูลของคุณ");
    }
    assertCanManageDepartment(scope, existing.parentId);
    assertCanManageDepartment(scope, parentId);
  }

  if (input.code !== existing.code) {
    const duplicate = await prisma.department.findUnique({ where: { code: input.code } });
    if (duplicate) {
      throw new AppError("รหัสหน่วยงานนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_DEPARTMENT_CODE",
        httpStatus: 409,
      });
    }
  }

  const isReactivating = input.isActive && !existing.isActive;
  if (parentId && (isMoving || isReactivating)) {
    await assertActiveParent(parentId);
  }

  if (!input.isActive && existing.isActive) {
    await assertCanDeactivate(existing.id);
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Serialise hierarchy changes: two concurrent moves could each look valid
      // and together form a cycle. The lock is released when the transaction ends.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('sru_ccms.department_tree'))`;
      const rows = await tx.department.findMany({ select: { id: true, parentId: true } });

      if (wouldCreateCycle(input.departmentId, parentId, rows)) {
        throw new AppError("ไม่สามารถย้ายหน่วยงานไปอยู่ใต้หน่วยงานลูกหลานของตนเองได้", {
          code: "DEPARTMENT_CYCLE",
          httpStatus: 400,
        });
      }

      await tx.department.update({
        where: { id: input.departmentId },
        data: {
          code: input.code,
          name: input.name,
          shortName: input.shortName ?? null,
          description: input.description ?? null,
          parentId: input.parentId ?? null,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "organization.department.updated",
          entityType: "department",
          entityId: input.departmentId,
          changes: {
            before: {
              code: existing.code,
              name: existing.name,
              parentId: existing.parentId,
              isActive: existing.isActive,
            },
            after: {
              code: input.code,
              name: input.name,
              parentId: input.parentId ?? null,
              isActive: input.isActive,
            },
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสหน่วยงานนี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_DEPARTMENT_CODE",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function deleteDepartment(
  departmentId: string,
  actor: ActorContext,
  scope: ScopeContext,
): Promise<void> {
  const department = await prisma.department.findUnique({
    where: { id: departmentId },
    include: { _count: { select: { children: true, teams: true, assignments: true } } },
  });

  if (!department) {
    throw new AppError("ไม่พบหน่วยงานที่ระบุ", { code: "DEPARTMENT_NOT_FOUND", httpStatus: 404 });
  }

  assertCanManageDepartment(scope, department.id);
  if (scope.scope !== "ALL" && !department.parentId) {
    throw outOfScope("คุณไม่มีสิทธิ์ลบหน่วยงานระดับสูงสุด");
  }

  if (department._count.children > 0) {
    throw new AppError("ไม่สามารถลบหน่วยงานที่มีหน่วยงานย่อยได้", {
      code: "DEPARTMENT_HAS_CHILDREN",
      httpStatus: 400,
    });
  }

  if (department._count.teams > 0) {
    throw new AppError("ไม่สามารถลบหน่วยงานที่ยังมีทีมงานได้", {
      code: "DEPARTMENT_HAS_TEAMS",
      httpStatus: 400,
    });
  }

  if (department._count.assignments > 0) {
    throw new AppError("ไม่สามารถลบหน่วยงานที่มีประวัติการดำรงตำแหน่งได้", {
      code: "DEPARTMENT_HAS_HISTORY",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.department.delete({ where: { id: departmentId } });
    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "organization.department.deleted",
        entityType: "department",
        entityId: departmentId,
        changes: { code: department.code, name: department.name },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}
