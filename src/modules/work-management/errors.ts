import { AppError } from "@/lib/errors/app-error";
import type { PermissionCode } from "@/modules/identity/permissions";
import { can, type WorkContext } from "@/modules/work-management/access";

export const invalid = (code: string, message: string): AppError =>
  new AppError(message, { code, httpStatus: 400 });

export const conflict = (code: string, message: string): AppError =>
  new AppError(message, { code, httpStatus: 409 });

export const denied = (code: string, message: string): AppError =>
  new AppError(message, { code, httpStatus: 403 });

/** Records outside the viewer's visibility answer exactly like missing ones. */
export const missing = (code: string, message: string): AppError =>
  new AppError(message, { code, httpStatus: 404 });

export const taskNotFound = (): AppError => missing("TASK_NOT_FOUND", "ไม่พบงานที่ระบุ");

export const invalidStatus = (): AppError =>
  conflict("INVALID_TASK_STATUS", "สถานะปัจจุบันของงานไม่รองรับการดำเนินการนี้");

export const taskLocked = (): AppError =>
  conflict("TASK_LOCKED", "งานอยู่ระหว่างตรวจหรือสิ้นสุดแล้ว จึงแก้ไขไม่ได้");

export const outOfScope = (message = "งานนี้อยู่นอกขอบเขตข้อมูลของคุณ"): AppError =>
  denied("OUT_OF_SCOPE", message);

export function requireCan(context: WorkContext, permission: PermissionCode): void {
  if (!can(context, permission)) {
    throw denied("FORBIDDEN", "คุณไม่มีสิทธิ์ดำเนินการนี้");
  }
}

export function requireText(value: string | undefined, code: string, message: string): string {
  const text = value?.trim() ?? "";
  if (!text) throw invalid(code, message);
  if (text.length > 2000) throw invalid("TEXT_TOO_LONG", "ข้อความยาวเกิน 2,000 ตัวอักษร");
  return text;
}
