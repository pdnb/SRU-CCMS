"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { ActionState } from "@/modules/identity/action-state";
import {
  actorForPermission,
  formOptionalString,
  formString,
  toActionError,
} from "@/modules/identity/actions/action-helpers";
import { assignRolesSchema, createUserSchema, updateUserSchema } from "@/modules/identity/schemas";
import { createPasswordResetLink } from "@/modules/identity/reset-password-service";
import {
  assignRoles,
  createUser,
  forceSignOut,
  setUserStatus,
  unlockUser,
  updateUser,
  setPasswordByAdmin,
} from "@/modules/identity/user-service";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

export async function createUserAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let newUserId: string;

  try {
    const actor = await actorForPermission("system.users.create");

    const parsed = createUserSchema.safeParse({
      username: formString(formData, "username"),
      email: formString(formData, "email"),
      displayName: formString(formData, "displayName"),
      firstName: formOptionalString(formData, "firstName"),
      lastName: formOptionalString(formData, "lastName"),
      phone: formOptionalString(formData, "phone"),
      positionTitle: formOptionalString(formData, "positionTitle"),
      password: formString(formData, "password"),
      roleIds: formData
        .getAll("roleIds")
        .filter((value): value is string => typeof value === "string"),
      // Admin-created accounts always start with a temporary password.
      mustChangePassword: true,
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    newUserId = await createUser(parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างผู้ใช้งานได้");
  }

  revalidatePath("/system/users");
  redirect(`/system/users/${newUserId}?created=1`);
}

export async function updateUserAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const userId = formString(formData, "userId");

  try {
    const actor = await actorForPermission("system.users.update");

    const parsed = updateUserSchema.safeParse({
      userId,
      email: formString(formData, "email"),
      displayName: formString(formData, "displayName"),
      firstName: formOptionalString(formData, "firstName"),
      lastName: formOptionalString(formData, "lastName"),
      phone: formOptionalString(formData, "phone"),
      positionTitle: formOptionalString(formData, "positionTitle"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await updateUser(parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถแก้ไขข้อมูลผู้ใช้งานได้");
  }

  revalidatePath("/system/users");
  revalidatePath(`/system/users/${userId}`);
  return { status: "success", message: "บันทึกข้อมูลผู้ใช้งานเรียบร้อยแล้ว" };
}

const statusFormSchema = z.object({
  userId: z.uuid(),
  status: z.enum(["ACTIVE", "INACTIVE"]),
});

export async function setUserStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.users.update");

    const parsed = statusFormSchema.safeParse({
      userId: formString(formData, "userId"),
      status: formString(formData, "status"),
    });

    if (!parsed.success) {
      return { status: "error", message: "ข้อมูลสถานะไม่ถูกต้อง" };
    }

    await setUserStatus(parsed.data.userId, parsed.data.status, actor);
    revalidatePath("/system/users");
    revalidatePath(`/system/users/${parsed.data.userId}`);

    return {
      status: "success",
      message: parsed.data.status === "ACTIVE" ? "เปิดใช้งานบัญชีแล้ว" : "ปิดใช้งานบัญชีแล้ว",
    };
  } catch (error) {
    return toActionError(error, "ไม่สามารถเปลี่ยนสถานะผู้ใช้งานได้");
  }
}

export async function unlockUserAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.users.update");
    const userId = formString(formData, "userId");

    if (!z.uuid().safeParse(userId).success) {
      return { status: "error", message: "รหัสผู้ใช้งานไม่ถูกต้อง" };
    }

    await unlockUser(userId, actor);
    revalidatePath(`/system/users/${userId}`);
    return { status: "success", message: "ปลดล็อกบัญชีแล้ว" };
  } catch (error) {
    return toActionError(error, "ไม่สามารถปลดล็อกบัญชีได้");
  }
}

export async function forceSignOutAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.users.update");
    const userId = formString(formData, "userId");

    if (!z.uuid().safeParse(userId).success) {
      return { status: "error", message: "รหัสผู้ใช้งานไม่ถูกต้อง" };
    }

    await forceSignOut(userId, actor);
    revalidatePath(`/system/users/${userId}`);
    return { status: "success", message: "ยกเลิกเซสชันทั้งหมดของผู้ใช้แล้ว" };
  } catch (error) {
    return toActionError(error, "ไม่สามารถยกเลิกเซสชันได้");
  }
}

export async function assignRolesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.users.assign_roles");
    const userId = formString(formData, "userId");
    const rawAssignments = formString(formData, "assignments");

    let assignments: unknown;
    try {
      assignments = JSON.parse(rawAssignments || "[]");
    } catch {
      return { status: "error", message: "ข้อมูลบทบาทไม่ถูกต้อง" };
    }

    const parsed = assignRolesSchema.safeParse({ userId, assignments });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await assignRoles(parsed.data, actor);
    revalidatePath(`/system/users/${userId}`);
    revalidatePath("/system/users");

    return {
      status: "success",
      message: "บันทึกบทบาทเรียบร้อยแล้ว ผู้ใช้จะต้องเข้าสู่ระบบใหม่เพื่อรับสิทธิ์ใหม่",
    };
  } catch (error) {
    return toActionError(error, "ไม่สามารถกำหนดบทบาทได้");
  }
}

const adminPasswordSchema = z
  .object({
    userId: z.uuid(),
    password: z.string().min(10, "รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร").max(128),
    confirmPassword: z.string().min(1, "กรุณายืนยันรหัสผ่าน"),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "รหัสผ่านและการยืนยันไม่ตรงกัน",
    path: ["confirmPassword"],
  });

export async function adminResetPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.users.reset_password");

    const parsed = adminPasswordSchema.safeParse({
      userId: formString(formData, "userId"),
      password: formString(formData, "password"),
      confirmPassword: formString(formData, "confirmPassword"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await setPasswordByAdmin(parsed.data.userId, parsed.data.password, actor);
    revalidatePath(`/system/users/${parsed.data.userId}`);

    return {
      status: "success",
      message: "ตั้งรหัสผ่านชั่วคราวแล้ว ผู้ใช้จะต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งถัดไป",
    };
  } catch (error) {
    return toActionError(error, "ไม่สามารถตั้งรหัสผ่านใหม่ได้");
  }
}

export async function generateResetLinkAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.users.reset_password");
    const userId = formString(formData, "userId");

    if (!z.uuid().safeParse(userId).success) {
      return { status: "error", message: "รหัสผู้ใช้งานไม่ถูกต้อง" };
    }

    const result = await createPasswordResetLink(userId, actor);
    revalidatePath(`/system/users/${userId}`);

    return {
      status: "success",
      message: `สร้างลิงก์ตั้งรหัสผ่านใหม่แล้ว (หมดอายุ ${result.expiresAt.toISOString()}) กรุณาส่งให้ผู้ใช้ผ่านช่องทางที่ปลอดภัย`,
      resetUrl: result.url,
    };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: error.message };
    }
    return toActionError(error, "ไม่สามารถสร้างลิงก์ตั้งรหัสผ่านได้");
  }
}
