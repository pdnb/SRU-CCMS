import { z } from "zod";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/modules/identity/password";

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,64}$/;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_PATTERN, "ชื่อผู้ใช้ต้องมี 3–64 ตัวอักษร ภาษาอังกฤษตัวพิมพ์เล็ก ตัวเลข . _ หรือ -");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("รูปแบบอีเมลไม่ถูกต้อง"))
  .refine((value) => value.length <= 320, "อีเมลยาวเกินไป");

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "ชื่อที่แสดงต้องมีอย่างน้อย 2 ตัวอักษร")
  .max(160, "ชื่อที่แสดงยาวเกินไป");

export const optionalText = (max: number, message: string) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined),
    z.string().trim().max(max, message).optional(),
  );

export const loginCredentialsSchema = z.object({
  username: z.string().trim().min(1, "กรุณากรอกชื่อผู้ใช้หรืออีเมล").max(320),
  password: z.string().min(1, "กรุณากรอกรหัสผ่าน").max(PASSWORD_MAX_LENGTH),
});

export const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(1, "กรุณากรอกชื่อผู้ใช้หรืออีเมล").max(320),
});

export const newPasswordValueSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `รหัสผ่านต้องยาวอย่างน้อย ${PASSWORD_MIN_LENGTH} ตัวอักษร`)
  .max(PASSWORD_MAX_LENGTH, `รหัสผ่านต้องยาวไม่เกิน ${PASSWORD_MAX_LENGTH} ตัวอักษร`);

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "กรุณากรอกรหัสผ่านปัจจุบัน").max(PASSWORD_MAX_LENGTH),
    newPassword: newPasswordValueSchema,
    confirmPassword: z.string().min(1, "กรุณายืนยันรหัสผ่านใหม่"),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "รหัสผ่านใหม่และการยืนยันไม่ตรงกัน",
    path: ["confirmPassword"],
  });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20, "ลิงก์ตั้งรหัสผ่านไม่ถูกต้อง").max(256),
    newPassword: newPasswordValueSchema,
    confirmPassword: z.string().min(1, "กรุณายืนยันรหัสผ่านใหม่"),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "รหัสผ่านใหม่และการยืนยันไม่ตรงกัน",
    path: ["confirmPassword"],
  });

export const createUserSchema = z.object({
  username: usernameSchema,
  email: z.union([emailSchema, z.literal("")]).optional(),
  displayName: displayNameSchema,
  firstName: optionalText(120, "ชื่อจริงยาวเกินไป"),
  lastName: optionalText(120, "นามสกุลยาวเกินไป"),
  phone: optionalText(32, "เบอร์โทรยาวเกินไป"),
  positionTitle: optionalText(160, "ตำแหน่งยาวเกินไป"),
  password: newPasswordValueSchema,
  roleIds: z.array(z.uuid()).max(20).default([]),
  mustChangePassword: z.coerce.boolean().optional(),
});

export const updateUserSchema = z.object({
  userId: z.uuid(),
  email: z.union([emailSchema, z.literal("")]).optional(),
  displayName: displayNameSchema,
  firstName: optionalText(120, "ชื่อจริงยาวเกินไป"),
  lastName: optionalText(120, "นามสกุลยาวเกินไป"),
  phone: optionalText(32, "เบอร์โทรยาวเกินไป"),
  positionTitle: optionalText(160, "ตำแหน่งยาวเกินไป"),
});

export const dataScopeSchema = z.enum(["ALL", "DEPARTMENT", "TEAM", "SELF"]);

export const roleAssignmentSchema = z.object({
  roleId: z.uuid(),
  scope: dataScopeSchema,
});

export const assignRolesSchema = z.object({
  userId: z.uuid(),
  assignments: z.array(roleAssignmentSchema).max(20),
});

export const createRoleSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,63}$/, "รหัสบทบาทต้องเป็นตัวพิมพ์ใหญ่ ตัวเลข หรือ _ (2–64 ตัวอักษร)"),
  name: z.string().trim().min(2, "ชื่อบทบาทต้องมีอย่างน้อย 2 ตัวอักษร").max(160),
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  permissionCodes: z.array(z.string().min(1)).max(200).default([]),
});

export const updateRoleSchema = z.object({
  roleId: z.uuid(),
  name: z.string().trim().min(2, "ชื่อบทบาทต้องมีอย่างน้อย 2 ตัวอักษร").max(160),
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
});

export const rolePermissionsSchema = z.object({
  roleId: z.uuid(),
  permissionCodes: z.array(z.string().min(1)).max(200),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

export const userListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(160).optional(),
  status: z.enum(["ALL", "ACTIVE", "INACTIVE", "LOCKED"]).default("ALL"),
  roleCode: z.string().trim().max(64).optional(),
});

export const auditListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(160).optional(),
  action: z.string().trim().max(100).optional(),
});

export const loginHistoryQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(160).optional(),
  success: z.enum(["ALL", "SUCCESS", "FAILED"]).default("ALL"),
  provider: z.enum(["ALL", "credentials", "google"]).default("ALL"),
});

export type LoginCredentialsInput = z.infer<typeof loginCredentialsSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type AssignRolesInput = z.infer<typeof assignRolesSchema>;
export type UserListQuery = z.infer<typeof userListQuerySchema>;
export type AuditListQuery = z.infer<typeof auditListQuerySchema>;
export type LoginHistoryQuery = z.infer<typeof loginHistoryQuerySchema>;
