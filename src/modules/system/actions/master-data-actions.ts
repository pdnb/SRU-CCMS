"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/modules/identity/action-state";
import {
  actorForPermission,
  formBoolean,
  formOptionalString,
  formString,
  toActionError,
} from "@/modules/identity/actions/action-helpers";
import {
  createMasterDataCategory,
  createMasterDataItem,
  deleteMasterDataCategory,
  deleteMasterDataItem,
  updateMasterDataCategory,
  updateMasterDataItem,
} from "@/modules/system/master-data-service";
import {
  masterDataCategorySchema,
  masterDataCategoryUpdateSchema,
  masterDataItemSchema,
  masterDataItemUpdateSchema,
} from "@/modules/system/schemas";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

function parseCategory(formData: FormData) {
  return masterDataCategorySchema.safeParse({
    code: formString(formData, "code"),
    name: formString(formData, "name"),
    description: formOptionalString(formData, "description"),
    isSystem: false,
  });
}

function parseItem(formData: FormData) {
  return masterDataItemSchema.safeParse({
    categoryId: formString(formData, "categoryId"),
    code: formString(formData, "code"),
    label: formString(formData, "label"),
    value: formOptionalString(formData, "value"),
    sortOrder: formString(formData, "sortOrder") || 0,
    isActive: formBoolean(formData, "isActive"),
  });
}

export async function createCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.master_data.manage");
    const parsed = parseCategory(formData);

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await createMasterDataCategory(parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างหมวดหมู่ข้อมูลหลักได้");
  }

  revalidatePath("/system/master-data");
  return { status: "success", message: "เพิ่มหมวดหมู่ข้อมูลหลักเรียบร้อยแล้ว" };
}

export async function updateCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.master_data.manage");
    const parsed = masterDataCategoryUpdateSchema.safeParse({
      categoryId: formString(formData, "categoryId"),
      code: formString(formData, "code"),
      name: formString(formData, "name"),
      description: formOptionalString(formData, "description"),
      isSystem: false,
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await updateMasterDataCategory(parsed.data.categoryId, parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถแก้ไขหมวดหมู่ข้อมูลหลักได้");
  }

  revalidatePath("/system/master-data");
  return { status: "success", message: "บันทึกหมวดหมู่ข้อมูลหลักเรียบร้อยแล้ว" };
}

const categoryIdSchema = z.object({ categoryId: z.uuid() });

export async function deleteCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.master_data.manage");
    const parsed = categoryIdSchema.safeParse({ categoryId: formString(formData, "categoryId") });

    if (!parsed.success) {
      return { status: "error", message: "รหัสหมวดหมู่ไม่ถูกต้อง" };
    }

    await deleteMasterDataCategory(parsed.data.categoryId, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถลบหมวดหมู่ข้อมูลหลักได้");
  }

  revalidatePath("/system/master-data");
  return { status: "success", message: "ลบหมวดหมู่ข้อมูลหลักเรียบร้อยแล้ว" };
}

export async function createItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.master_data.manage");
    const parsed = parseItem(formData);

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await createMasterDataItem(parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างรายการข้อมูลหลักได้");
  }

  revalidatePath("/system/master-data");
  return { status: "success", message: "เพิ่มรายการข้อมูลหลักเรียบร้อยแล้ว" };
}

export async function updateItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.master_data.manage");
    const parsed = masterDataItemUpdateSchema.safeParse({
      itemId: formString(formData, "itemId"),
      categoryId: formString(formData, "categoryId"),
      code: formString(formData, "code"),
      label: formString(formData, "label"),
      value: formOptionalString(formData, "value"),
      sortOrder: formString(formData, "sortOrder") || 0,
      isActive: formBoolean(formData, "isActive"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await updateMasterDataItem(parsed.data.itemId, parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถแก้ไขรายการข้อมูลหลักได้");
  }

  revalidatePath("/system/master-data");
  return { status: "success", message: "บันทึกรายการข้อมูลหลักเรียบร้อยแล้ว" };
}

export async function deleteItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.master_data.manage");
    const parsed = z
      .object({ itemId: z.uuid() })
      .safeParse({ itemId: formString(formData, "itemId") });

    if (!parsed.success) {
      return { status: "error", message: "รหัสรายการไม่ถูกต้อง" };
    }

    await deleteMasterDataItem(parsed.data.itemId, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถลบรายการข้อมูลหลักได้");
  }

  revalidatePath("/system/master-data");
  return { status: "success", message: "ลบรายการข้อมูลหลักเรียบร้อยแล้ว" };
}
