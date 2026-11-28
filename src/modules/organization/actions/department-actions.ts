"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/modules/identity/action-state";
import {
  formBoolean,
  formOptionalString,
  formString,
  toActionError,
} from "@/modules/identity/actions/action-helpers";
import { actorAndScopeForPermission } from "@/modules/organization/actions/helpers";
import {
  createDepartment,
  deleteDepartment,
  updateDepartment,
} from "@/modules/organization/department-service";
import { departmentCreateSchema, departmentUpdateSchema } from "@/modules/organization/schemas";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

export async function createDepartmentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let departmentId: string;

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.departments.create");

    const parsed = departmentCreateSchema.safeParse({
      code: formString(formData, "code"),
      name: formString(formData, "name"),
      shortName: formOptionalString(formData, "shortName"),
      description: formOptionalString(formData, "description"),
      parentId: formString(formData, "parentId"),
      sortOrder: formString(formData, "sortOrder") || 0,
      isActive: formBoolean(formData, "isActive"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    departmentId = await createDepartment(parsed.data, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างหน่วยงานได้");
  }

  revalidatePath("/organization/departments");
  redirect(`/organization/departments/${departmentId}?created=1`);
}

export async function updateDepartmentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const departmentId = formString(formData, "departmentId");

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.departments.update");

    const parsed = departmentUpdateSchema.safeParse({
      departmentId,
      code: formString(formData, "code"),
      name: formString(formData, "name"),
      shortName: formOptionalString(formData, "shortName"),
      description: formOptionalString(formData, "description"),
      parentId: formString(formData, "parentId"),
      sortOrder: formString(formData, "sortOrder") || 0,
      isActive: formBoolean(formData, "isActive"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await updateDepartment(parsed.data, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถแก้ไขหน่วยงานได้");
  }

  revalidatePath("/organization/departments");
  revalidatePath(`/organization/departments/${departmentId}`);
  return { status: "success", message: "บันทึกข้อมูลหน่วยงานเรียบร้อยแล้ว" };
}

const deleteSchema = z.object({ departmentId: z.uuid() });

export async function deleteDepartmentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.departments.delete");
    const parsed = deleteSchema.safeParse({ departmentId: formString(formData, "departmentId") });

    if (!parsed.success) {
      return { status: "error", message: "รหัสหน่วยงานไม่ถูกต้อง" };
    }

    await deleteDepartment(parsed.data.departmentId, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถลบหน่วยงานได้");
  }

  revalidatePath("/organization/departments");
  redirect("/organization/departments?deleted=1");
}
