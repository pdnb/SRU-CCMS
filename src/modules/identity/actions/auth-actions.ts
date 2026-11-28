"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/lib/auth/auth";
import { getRequestMeta } from "@/lib/http/request";
import { logger } from "@/lib/logger";
import { AppError, isAppError } from "@/lib/errors/app-error";
import type { ActionState } from "@/modules/identity/action-state";
import { safeCallbackUrl } from "@/modules/identity/auth-policy";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginCredentialsSchema,
  resetPasswordSchema,
} from "@/modules/identity/schemas";
import {
  changeOwnPassword,
  requestPasswordReset,
  resetPassword,
} from "@/modules/identity/reset-password-service";
import { safelyWriteAudit } from "@/modules/identity/audit-service";
import { getSessionAccess, requireAuth } from "@/modules/identity/session";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

function toErrorState(error: unknown): ActionState {
  if (isAppError(error)) {
    return { status: "error", message: error.message };
  }

  logger.error({ err: error }, "Authentication action failed");
  return { status: "error", message: "เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง" };
}

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = loginCredentialsSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssue(parsed.error) };
  }

  const callbackUrl = safeCallbackUrl(formData.get("callbackUrl"));

  try {
    await signIn("credentials", {
      username: parsed.data.username,
      password: parsed.data.password,
      redirect: false,
      redirectTo: callbackUrl,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        status: "error",
        message: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีถูกล็อกชั่วคราว",
      };
    }

    return toErrorState(error);
  }

  redirect(callbackUrl);
}

export async function googleLoginAction(formData: FormData): Promise<void> {
  const callbackUrl = safeCallbackUrl(formData.get("callbackUrl"));
  await signIn("google", { redirectTo: callbackUrl });
}

export async function logoutAction(): Promise<void> {
  const access = await getSessionAccess();

  if (access) {
    const meta = await getRequestMeta();
    await safelyWriteAudit({
      actorUserId: access.id,
      action: "auth.logout",
      entityType: "user",
      entityId: access.id,
      ...meta,
    });
  }

  await signOut({ redirectTo: "/login" });
}

export async function requestPasswordResetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = forgotPasswordSchema.safeParse({
    identifier: formData.get("identifier"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssue(parsed.error) };
  }

  try {
    const meta = await getRequestMeta();
    const result = await requestPasswordReset(parsed.data.identifier, meta);

    return {
      status: "success",
      message: "หากบัญชีนี้มีอยู่ในระบบ เราได้สร้างลิงก์ตั้งรหัสผ่านใหม่แล้ว กรุณาตรวจสอบอีเมลหรือติดต่อผู้ดูแลระบบ",
      resetUrl: result.developmentResetUrl,
    };
  } catch (error) {
    if (isAppError(error)) {
      return { status: "error", message: error.message };
    }

    logger.error({ err: error }, "Password reset request failed");
    return {
      status: "success",
      message: "หากบัญชีนี้มีอยู่ในระบบ เราได้สร้างลิงก์ตั้งรหัสผ่านใหม่แล้ว กรุณาตรวจสอบอีเมลหรือติดต่อผู้ดูแลระบบ",
    };
  }
}

export async function resetPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = resetPasswordSchema.safeParse({
    token: formData.get("token"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssue(parsed.error) };
  }

  try {
    const meta = await getRequestMeta();
    await resetPassword(parsed.data.token, parsed.data.newPassword, meta);

    return {
      status: "success",
      message: "ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่",
      redirectTo: "/login",
    };
  } catch (error) {
    return toErrorState(error);
  }
}

export async function changePasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const access = await requireAuth();

  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return { status: "error", message: firstIssue(parsed.error) };
  }

  try {
    const meta = await getRequestMeta();
    await changeOwnPassword(access.id, parsed.data.currentPassword, parsed.data.newPassword, meta);

    return {
      status: "success",
      message: "เปลี่ยนรหัสผ่านเรียบร้อยแล้ว เพื่อความปลอดภัยกรุณาเข้าสู่ระบบใหม่",
      redirectTo: "/login?passwordChanged=1",
    };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: error.message };
    }

    logger.error({ err: error }, "Change password failed");
    return { status: "error", message: "เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง" };
  }
}
