"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/modules/identity/action-state";
import {
  actorForPermission,
  formOptionalString,
  formString,
  toActionError,
} from "@/modules/identity/actions/action-helpers";
import {
  createRoleSchema,
  rolePermissionsSchema,
  updateRoleSchema,
} from "@/modules/identity/schemas";
import {
  createRole,
  deleteRole,
  setRolePermissions,
  updateRole,
} from "@/modules/identity/role-service";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

export async function createRoleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let roleId: string;

  try {
    const actor = await actorForPermission("system.roles.create");

    const parsed = createRoleSchema.safeParse({
      code: formString(formData, "code"),
      name: formString(formData, "name"),
      description: formOptionalString(formData, "description"),
      permissionCodes: formData
        .getAll("permissionCodes")
        .filter((value): value is string => typeof value === "string"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    roleId = await createRole(parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างบทบาทได้");
  }

  revalidatePath("/system/roles");
  redirect(`/system/roles/${roleId}?created=1`);
}

export async function updateRoleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.roles.update");

    const parsed = updateRoleSchema.safeParse({
      roleId: formString(formData, "roleId"),
      name: formString(formData, "name"),
      description: formOptionalString(formData, "description"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await updateRole(
      parsed.data.roleId,
      { name: parsed.data.name, description: parsed.data.description },
      actor,
    );

    revalidatePath("/system/roles");
    revalidatePath(`/system/roles/${parsed.data.roleId}`);
    return { status: "success", message: "บันทึกข้อมูลบทบาทเรียบร้อยแล้ว" };
  } catch (error) {
    return toActionError(error, "ไม่สามารถแก้ไขบทบาทได้");
  }
}

export async function setRolePermissionsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.roles.assign_permissions");

    const parsed = rolePermissionsSchema.safeParse({
      roleId: formString(formData, "roleId"),
      permissionCodes: formData
        .getAll("permissionCodes")
        .filter((value): value is string => typeof value === "string"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await setRolePermissions(parsed.data.roleId, parsed.data.permissionCodes, actor);

    revalidatePath("/system/roles");
    revalidatePath(`/system/roles/${parsed.data.roleId}`);
    return {
      status: "success",
      message: "บันทึกสิทธิ์ของบทบาทแล้ว ผู้ใช้ในบทบาทนี้จะต้องเข้าสู่ระบบใหม่",
    };
  } catch (error) {
    return toActionError(error, "ไม่สามารถกำหนดสิทธิ์ของบทบาทได้");
  }
}

const deleteRoleSchema = z.object({ roleId: z.uuid() });

export async function deleteRoleAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.roles.delete");

    const parsed = deleteRoleSchema.safeParse({
      roleId: formString(formData, "roleId"),
    });

    if (!parsed.success) {
      return { status: "error", message: "รหัสบทบาทไม่ถูกต้อง" };
    }

    await deleteRole(parsed.data.roleId, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถลบบทบาทได้");
  }

  revalidatePath("/system/roles");
  redirect("/system/roles?deleted=1");
}
