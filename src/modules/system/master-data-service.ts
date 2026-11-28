import "server-only";
import { prisma } from "@/lib/db/prisma";
import { isUniqueError } from "@/lib/db/errors";
import { AppError } from "@/lib/errors/app-error";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";
import type { MasterDataCategoryInput, MasterDataItemInput } from "@/modules/system/schemas";

export async function listMasterData() {
  return prisma.masterDataCategory.findMany({
    orderBy: { code: "asc" },
    include: { items: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }] } },
  });
}

export async function getMasterDataCategory(categoryId: string) {
  const category = await prisma.masterDataCategory.findUnique({
    where: { id: categoryId },
    include: { items: { orderBy: [{ sortOrder: "asc" }, { label: "asc" }] } },
  });

  if (!category) {
    throw new AppError("ไม่พบหมวดหมู่ข้อมูลหลักที่ระบุ", {
      code: "MASTER_DATA_CATEGORY_NOT_FOUND",
      httpStatus: 404,
    });
  }

  return category;
}

export async function listMasterDataOptions(categoryCode: string) {
  return prisma.masterDataItem.findMany({
    where: { isActive: true, category: { code: categoryCode } },
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
    select: { id: true, code: true, label: true, value: true },
  });
}

export async function createMasterDataCategory(
  input: MasterDataCategoryInput,
  actor: ActorContext,
): Promise<string> {
  const duplicate = await prisma.masterDataCategory.findUnique({ where: { code: input.code } });
  if (duplicate) {
    throw new AppError("รหัสหมวดหมู่นี้ถูกใช้งานแล้ว", {
      code: "DUPLICATE_MASTER_DATA_CODE",
      httpStatus: 409,
    });
  }

  try {
    const category = await prisma.$transaction(async (tx) => {
      const created = await tx.masterDataCategory.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description,
          isSystem: input.isSystem,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "system.master_data.category_created",
          entityType: "master_data_category",
          entityId: created.id,
          changes: { code: created.code, name: created.name },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    return category.id;
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสหมวดหมู่นี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_MASTER_DATA_CODE",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function updateMasterDataCategory(
  categoryId: string,
  input: MasterDataCategoryInput,
  actor: ActorContext,
): Promise<void> {
  const existing = await prisma.masterDataCategory.findUnique({ where: { id: categoryId } });
  if (!existing) {
    throw new AppError("ไม่พบหมวดหมู่ข้อมูลหลักที่ระบุ", {
      code: "MASTER_DATA_CATEGORY_NOT_FOUND",
      httpStatus: 404,
    });
  }

  if (existing.isSystem && input.code !== existing.code) {
    throw new AppError("ไม่สามารถเปลี่ยนรหัสของข้อมูลหลักระบบได้ (โปรแกรมอ้างอิงรหัสนี้)", {
      code: "MASTER_DATA_CODE_IMMUTABLE",
      httpStatus: 400,
    });
  }

  if (input.code !== existing.code) {
    const duplicate = await prisma.masterDataCategory.findUnique({ where: { code: input.code } });
    if (duplicate) {
      throw new AppError("รหัสหมวดหมู่นี้ถูกใช้งานแล้ว", {
        code: "DUPLICATE_MASTER_DATA_CODE",
        httpStatus: 409,
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.masterDataCategory.update({
      where: { id: categoryId },
      data: {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
      },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "system.master_data.category_updated",
        entityType: "master_data_category",
        entityId: categoryId,
        changes: { before: existing.name, after: input.name },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function deleteMasterDataCategory(
  categoryId: string,
  actor: ActorContext,
): Promise<void> {
  const category = await prisma.masterDataCategory.findUnique({
    where: { id: categoryId },
    include: { _count: { select: { items: true } } },
  });

  if (!category) {
    throw new AppError("ไม่พบหมวดหมู่ข้อมูลหลักที่ระบุ", {
      code: "MASTER_DATA_CATEGORY_NOT_FOUND",
      httpStatus: 404,
    });
  }

  if (category.isSystem) {
    throw new AppError("ไม่สามารถลบหมวดหมู่ข้อมูลหลักของระบบได้", {
      code: "MASTER_DATA_SYSTEM_CATEGORY",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.masterDataCategory.delete({ where: { id: categoryId } });
    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "system.master_data.category_deleted",
        entityType: "master_data_category",
        entityId: categoryId,
        changes: { code: category.code, name: category.name, items: category._count.items },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function createMasterDataItem(
  input: MasterDataItemInput,
  actor: ActorContext,
): Promise<string> {
  const category = await prisma.masterDataCategory.findUnique({
    where: { id: input.categoryId },
  });
  if (!category) {
    throw new AppError("ไม่พบหมวดหมู่ข้อมูลหลักที่ระบุ", {
      code: "MASTER_DATA_CATEGORY_NOT_FOUND",
      httpStatus: 404,
    });
  }

  const duplicate = await prisma.masterDataItem.findUnique({
    where: { categoryId_code: { categoryId: input.categoryId, code: input.code } },
  });
  if (duplicate) {
    throw new AppError("รหัสรายการนี้มีอยู่ในหมวดหมู่แล้ว", {
      code: "DUPLICATE_MASTER_DATA_ITEM",
      httpStatus: 409,
    });
  }

  try {
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.masterDataItem.create({
        data: {
          categoryId: input.categoryId,
          code: input.code,
          label: input.label,
          value: input.value,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "system.master_data.item_created",
          entityType: "master_data_item",
          entityId: created.id,
          changes: {
            category: category.code,
            code: created.code,
            label: created.label,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    return item.id;
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสรายการนี้มีอยู่ในหมวดหมู่แล้ว", {
        code: "DUPLICATE_MASTER_DATA_ITEM",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function updateMasterDataItem(
  itemId: string,
  input: MasterDataItemInput,
  actor: ActorContext,
): Promise<void> {
  const existing = await prisma.masterDataItem.findUnique({
    where: { id: itemId },
    include: { category: { select: { isSystem: true } } },
  });
  if (!existing) {
    throw new AppError("ไม่พบรายการข้อมูลหลักที่ระบุ", {
      code: "MASTER_DATA_ITEM_NOT_FOUND",
      httpStatus: 404,
    });
  }

  if (input.categoryId !== existing.categoryId) {
    throw new AppError("ไม่สามารถย้ายรายการไปยังหมวดหมู่อื่นได้", {
      code: "MASTER_DATA_CATEGORY_IMMUTABLE",
      httpStatus: 400,
    });
  }

  if (existing.category.isSystem && input.code !== existing.code) {
    throw new AppError("ไม่สามารถเปลี่ยนรหัสของข้อมูลหลักระบบได้ (โปรแกรมอ้างอิงรหัสนี้)", {
      code: "MASTER_DATA_CODE_IMMUTABLE",
      httpStatus: 400,
    });
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.masterDataItem.update({
        where: { id: itemId },
        data: {
          code: input.code,
          label: input.label,
          value: input.value ?? null,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "system.master_data.item_updated",
          entityType: "master_data_item",
          entityId: itemId,
          changes: {
            before: { code: existing.code, label: existing.label, isActive: existing.isActive },
            after: { code: input.code, label: input.label, isActive: input.isActive },
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("รหัสรายการนี้มีอยู่ในหมวดหมู่แล้ว", {
        code: "DUPLICATE_MASTER_DATA_ITEM",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function deleteMasterDataItem(itemId: string, actor: ActorContext): Promise<void> {
  const item = await prisma.masterDataItem.findUnique({
    where: { id: itemId },
    include: { category: { select: { code: true, isSystem: true } } },
  });

  if (!item) {
    throw new AppError("ไม่พบรายการข้อมูลหลักที่ระบุ", {
      code: "MASTER_DATA_ITEM_NOT_FOUND",
      httpStatus: 404,
    });
  }

  if (item.category.isSystem) {
    throw new AppError("ไม่สามารถลบรายการของหมวดหมู่ระบบได้ (ให้ปิดใช้งานแทน)", {
      code: "MASTER_DATA_SYSTEM_ITEM",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.masterDataItem.delete({ where: { id: itemId } });
    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "system.master_data.item_deleted",
        entityType: "master_data_item",
        entityId: itemId,
        changes: { category: item.category.code, code: item.code, label: item.label },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}
