import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim().length === 0 ? undefined : value;

export const optionalText = (max: number, message: string) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max, message).optional());

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ต้องเป็น YYYY-MM-DD")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

export const optionalDateOnly = z.preprocess(emptyToUndefined, dateOnly.optional());

export const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z][A-Z0-9_-]{1,31}$/,
    "รหัสต้องเป็นตัวพิมพ์ใหญ่ ตัวเลข _ หรือ - (2–32 ตัวอักษร และเริ่มด้วยตัวอักษร)",
  );

export const nameSchema = z.string().trim().min(2, "ชื่อต้องมีอย่างน้อย 2 ตัวอักษร").max(160, "ชื่อยาวเกินไป");

export const uuidSchema = z.uuid("รหัสอ้างอิงไม่ถูกต้อง");

export const departmentCreateSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  shortName: optionalText(64, "ชื่อย่อยาวเกินไป"),
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  parentId: z.preprocess(emptyToUndefined, uuidSchema.optional()),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const departmentUpdateSchema = departmentCreateSchema.extend({
  departmentId: uuidSchema,
});

export const positionCreateSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  level: z.coerce.number().int().min(0).max(99).default(0),
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  isActive: z.boolean().default(true),
});

export const positionUpdateSchema = positionCreateSchema.extend({
  positionId: uuidSchema,
});

export const teamCreateSchema = z.object({
  departmentId: uuidSchema,
  code: codeSchema,
  name: nameSchema,
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  isActive: z.boolean().default(true),
});

export const teamUpdateSchema = teamCreateSchema.extend({
  teamId: uuidSchema,
});

export const addTeamMemberSchema = z.object({
  teamId: uuidSchema,
  personnelId: uuidSchema,
  role: z.enum(["LEADER", "MEMBER"]).default("MEMBER"),
  startDate: optionalDateOnly,
  note: optionalText(500, "หมายเหตุยาวเกินไป"),
});

export const endTeamMemberSchema = z.object({
  memberId: uuidSchema,
  endDate: optionalDateOnly,
});

export const personnelStatusSchema = z.enum(["ACTIVE", "INACTIVE", "RETIRED"]);

export const personnelCreateSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{2,32}$/, "รหัสบุคลากรต้องมี 2–32 ตัวอักษร (ตัวอักษร ตัวเลข . _ -)"),
  firstName: z.string().trim().min(1, "กรุณากรอกชื่อ").max(120),
  lastName: z.string().trim().min(1, "กรุณากรอกนามสกุล").max(120),
  displayName: optionalText(200, "ชื่อที่แสดงยาวเกินไป"),
  email: z.preprocess(
    emptyToUndefined,
    z.string().trim().toLowerCase().pipe(z.email("รูปแบบอีเมลไม่ถูกต้อง")).optional(),
  ),
  phone: optionalText(32, "เบอร์โทรยาวเกินไป"),
  hiredAt: optionalDateOnly,
  // New records start ACTIVE; ending employment goes through the status workflow
  // so that open assignment and membership periods are closed consistently.
  status: z.literal("ACTIVE", "บุคลากรใหม่ต้องมีสถานะปฏิบัติงาน").default("ACTIVE"),
  userId: z.preprocess(emptyToUndefined, uuidSchema.optional()),
  departmentId: uuidSchema,
  positionId: z.preprocess(emptyToUndefined, uuidSchema.optional()),
  startDate: optionalDateOnly,
});

export const personnelUpdateSchema = z.object({
  personnelId: uuidSchema,
  firstName: z.string().trim().min(1, "กรุณากรอกชื่อ").max(120),
  lastName: z.string().trim().min(1, "กรุณากรอกนามสกุล").max(120),
  displayName: optionalText(200, "ชื่อที่แสดงยาวเกินไป"),
  email: z.preprocess(
    emptyToUndefined,
    z.string().trim().toLowerCase().pipe(z.email("รูปแบบอีเมลไม่ถูกต้อง")).optional(),
  ),
  phone: optionalText(32, "เบอร์โทรยาวเกินไป"),
  hiredAt: optionalDateOnly,
});

export const personnelStatusUpdateSchema = z.object({
  personnelId: uuidSchema,
  status: personnelStatusSchema,
  endedAt: optionalDateOnly,
});

export const personnelAssignSchema = z.object({
  personnelId: uuidSchema,
  departmentId: uuidSchema,
  positionId: z.preprocess(emptyToUndefined, uuidSchema.optional()),
  startDate: optionalDateOnly,
  note: optionalText(500, "หมายเหตุยาวเกินไป"),
});

export const personnelLinkUserSchema = z.object({
  personnelId: uuidSchema,
  userId: z.preprocess(emptyToUndefined, uuidSchema.optional()),
});

// List query parameters come from the URL, so every field falls back to a safe
// default instead of failing the whole page.
const listParams = {
  page: z.coerce.number().int().min(1).max(100_000).default(1).catch(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20).catch(20),
  q: z.string().trim().max(160).optional().catch(undefined),
  order: z.enum(["asc", "desc"]).default("asc").catch("asc"),
};

const activeFilter = z.enum(["ALL", "ACTIVE", "INACTIVE"]).default("ALL").catch("ALL");

const optionalUuidParam = z.preprocess(emptyToUndefined, uuidSchema.optional()).catch(undefined);

export const departmentListQuerySchema = z.object({
  ...listParams,
  status: activeFilter,
  sort: z.enum(["tree", "code", "name"]).default("tree").catch("tree"),
});

export const positionListQuerySchema = z.object({
  ...listParams,
  status: activeFilter,
  sort: z.enum(["level", "code", "name"]).default("level").catch("level"),
});

export const teamListQuerySchema = z.object({
  ...listParams,
  status: activeFilter,
  departmentId: optionalUuidParam,
  sort: z.enum(["name", "code", "department"]).default("name").catch("name"),
});

export const personnelListQuerySchema = z.object({
  ...listParams,
  departmentId: optionalUuidParam,
  teamId: optionalUuidParam,
  status: z.enum(["ALL", "ACTIVE", "INACTIVE", "RETIRED"]).default("ALL").catch("ALL"),
  sort: z.enum(["name", "code"]).default("name").catch("name"),
});

export type DepartmentCreateInput = z.infer<typeof departmentCreateSchema>;
export type DepartmentUpdateInput = z.infer<typeof departmentUpdateSchema>;
export type PositionCreateInput = z.infer<typeof positionCreateSchema>;
export type TeamCreateInput = z.infer<typeof teamCreateSchema>;
export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;
export type PersonnelCreateInput = z.infer<typeof personnelCreateSchema>;
export type PersonnelUpdateInput = z.infer<typeof personnelUpdateSchema>;
export type PersonnelAssignInput = z.infer<typeof personnelAssignSchema>;
export type PersonnelListQuery = z.infer<typeof personnelListQuerySchema>;
export type DepartmentListQuery = z.infer<typeof departmentListQuerySchema>;
export type PositionListQuery = z.infer<typeof positionListQuerySchema>;
export type TeamListQuery = z.infer<typeof teamListQuerySchema>;
