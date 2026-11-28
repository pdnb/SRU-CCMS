import { z } from "zod";
import {
  ApproverType,
  AttachmentKind,
  ProjectStatus,
  TaskPriority,
  TaskStatus,
  WorkPlanStatus,
} from "@/generated/prisma/enums";
import { codeSchema, optionalText, uuidSchema } from "@/modules/organization/schemas";

const blankToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim().length === 0 ? undefined : value;

/** Date-only input; rejects days that do not exist instead of rolling over. */
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ต้องเป็น YYYY-MM-DD")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
  }, "ไม่มีวันที่นี้ในปฏิทิน")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const optionalDate = z.preprocess(blankToUndefined, calendarDate.optional());
const optionalId = z.preprocess(blankToUndefined, uuidSchema.optional());

const title = z.string().trim().min(3, "ชื่อต้องมีอย่างน้อย 3 ตัวอักษร").max(200, "ชื่อยาวเกิน 200 ตัวอักษร");

const taskFields = {
  title,
  description: optionalText(5000, "รายละเอียดยาวเกิน 5,000 ตัวอักษร"),
  departmentId: uuidSchema,
  teamId: optionalId,
  projectId: optionalId,
  priority: z.enum(TaskPriority, "ลำดับความสำคัญไม่ถูกต้อง"),
  startDate: optionalDate,
  dueDate: optionalDate,
  minEvidenceCount: z.coerce
    .number()
    .int()
    .min(0, "จำนวนหลักฐานต้องไม่ติดลบ")
    .max(20, "กำหนดหลักฐานได้ไม่เกิน 20 ไฟล์"),
  approvalWorkflowId: optionalId,
};

export const assigneesSchema = z.object({
  assigneeIds: z.array(uuidSchema).max(20, "มอบหมายได้ไม่เกิน 20 คน").default([]),
  primaryId: optionalId,
});

export const taskCreateSchema = z.object({
  ...taskFields,
  ...assigneesSchema.shape,
  asDraft: z.boolean().default(false),
});

export const taskUpdateSchema = z.object({ ...taskFields, approvalWorkflowId: uuidSchema });

export const progressSchema = z.object({
  progress: z.coerce
    .number("กรุณาระบุความคืบหน้า")
    .int("ความคืบหน้าต้องเป็นจำนวนเต็ม")
    .min(0)
    .max(100, "ความคืบหน้าต้องอยู่ระหว่าง 0–100"),
  note: z.string().trim().max(2000),
});

export const decisionSchema = z.object({
  approvalId: uuidSchema,
  decision: z.enum(["APPROVE", "RETURN"], "กรุณาเลือกผลการตรวจ"),
  comment: optionalText(2000, "ความเห็นยาวเกิน 2,000 ตัวอักษร"),
});

export const attachmentKindSchema = z.enum(AttachmentKind, "ประเภทไฟล์แนบไม่ถูกต้อง");

export const workPlanSchema = z.object({
  code: codeSchema,
  name: title,
  description: optionalText(2000, "รายละเอียดยาวเกิน 2,000 ตัวอักษร"),
  fiscalYearId: uuidSchema,
  departmentId: uuidSchema,
});

export const projectSchema = z.object({
  code: codeSchema,
  name: title,
  description: optionalText(2000, "รายละเอียดยาวเกิน 2,000 ตัวอักษร"),
  departmentId: uuidSchema,
  workPlanId: optionalId,
  managerPersonnelId: optionalId,
  startDate: optionalDate,
  endDate: optionalDate,
});

export const workPlanStatusSchema = z.enum(WorkPlanStatus);
export const projectStatusSchema = z.enum(ProjectStatus);

export const workflowSchema = z.object({
  code: codeSchema,
  name: title,
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  isActive: z.boolean(),
  isDefault: z.boolean(),
  steps: z
    .array(
      z
        .object({
          name: z.string().trim().min(2, "กรุณาตั้งชื่อขั้นตอน").max(160),
          approverType: z.enum(ApproverType),
          roleId: optionalId,
        })
        .refine((step) => step.approverType !== "ROLE" || step.roleId !== undefined, {
          message: "กรุณาเลือกบทบาทผู้อนุมัติ",
        }),
    )
    .min(1, "ต้องมีขั้นตอนอย่างน้อย 1 ขั้น")
    .max(5, "กำหนดได้ไม่เกิน 5 ขั้น"),
});

// List query parameters come from the URL, so every field falls back safely.
const listParams = {
  page: z.coerce.number().int().min(1).max(100_000).default(1).catch(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20).catch(20),
  q: z.string().trim().max(160).optional().catch(undefined),
  order: z.enum(["asc", "desc"]).default("desc").catch("desc"),
};

const idParam = optionalId.catch(undefined);

export const taskListQuerySchema = z.object({
  ...listParams,
  status: z
    .enum({ ALL: "ALL", ...TaskStatus })
    .default("ALL")
    .catch("ALL"),
  priority: z
    .enum({ ALL: "ALL", ...TaskPriority })
    .default("ALL")
    .catch("ALL"),
  departmentId: idParam,
  projectId: idParam,
  view: z.enum(["all", "mine", "created"]).default("all").catch("all"),
  overdue: z.literal("1").optional().catch(undefined),
  sort: z
    .enum(["createdAt", "dueDate", "taskNo", "title", "priority", "status"])
    .default("createdAt")
    .catch("createdAt"),
});

export const workPlanListQuerySchema = z.object({
  ...listParams,
  status: z
    .enum({ ALL: "ALL", ...WorkPlanStatus })
    .default("ALL")
    .catch("ALL"),
  fiscalYearId: idParam,
  departmentId: idParam,
  sort: z.enum(["createdAt", "code", "name"]).default("createdAt").catch("createdAt"),
});

export const projectListQuerySchema = z.object({
  ...listParams,
  status: z
    .enum({ ALL: "ALL", ...ProjectStatus })
    .default("ALL")
    .catch("ALL"),
  departmentId: idParam,
  workPlanId: idParam,
  sort: z.enum(["createdAt", "code", "name", "endDate"]).default("createdAt").catch("createdAt"),
});

export type TaskListQuery = z.infer<typeof taskListQuerySchema>;
export type WorkPlanListQuery = z.infer<typeof workPlanListQuerySchema>;
export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;
export type WorkPlanInput = z.infer<typeof workPlanSchema>;
export type ProjectInput = z.infer<typeof projectSchema>;
