import { z } from "zod";
import { TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import { codeSchema, nameSchema, optionalText, uuidSchema } from "@/modules/organization/schemas";
import { idParam, listParams, optionalId, requiredText } from "@/modules/service-shared/schemas";

const priority = z.enum(TicketPriority, "ลำดับความสำคัญไม่ถูกต้อง");

export const ticketCreateSchema = z.object({
  title: requiredText(3, 200, "หัวข้อ"),
  description: requiredText(3, 5000, "รายละเอียด"),
  categoryId: z.uuid("กรุณาเลือกหมวดหมู่"),
  priority,
  assetId: optionalId,
  contactName: optionalText(200, "ชื่อผู้ติดต่อยาวเกินไป"),
  contactPhone: optionalText(32, "เบอร์โทรยาวเกินไป"),
  location: optionalText(200, "สถานที่ยาวเกินไป"),
});

export const reclassifySchema = z.object({
  categoryId: uuidSchema,
  priority,
  reason: z.string().max(2000),
});

export const confirmSchema = z.object({
  rating: z.coerce.number("กรุณาให้คะแนน").int().min(1, "กรุณาให้คะแนน 1–5").max(5),
  comment: optionalText(2000, "ความเห็นยาวเกิน 2,000 ตัวอักษร"),
});

export const ticketCategorySchema = z.object({
  code: codeSchema,
  name: nameSchema,
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  departmentId: z.uuid("กรุณาเลือกหน่วยงานผู้รับเรื่อง"),
  teamId: optionalId,
  isActive: z.boolean(),
});

const minutes = z.coerce
  .number("กรุณาระบุจำนวนนาที")
  .int("จำนวนนาทีต้องเป็นจำนวนเต็ม")
  .min(1, "ต้องมากกว่า 0 นาที")
  .max(525_600, "กำหนดได้ไม่เกิน 1 ปี");

export const slaPolicySchema = z.object({
  name: nameSchema,
  priority,
  categoryId: optionalId,
  responseMinutes: minutes,
  resolutionMinutes: minutes,
  isActive: z.boolean(),
});

export const ticketListQuerySchema = z.object({
  ...listParams,
  status: z
    .enum({ ALL: "ALL", OPEN: "OPEN", ...TicketStatus })
    .default("ALL")
    .catch("ALL"),
  priority: z
    .enum({ ALL: "ALL", ...TicketPriority })
    .default("ALL")
    .catch("ALL"),
  categoryId: idParam,
  departmentId: idParam,
  view: z.enum(["all", "mine", "assigned", "unassigned"]).default("all").catch("all"),
  overdue: z.literal("1").optional().catch(undefined),
  sort: z
    .enum(["createdAt", "ticketNo", "resolutionDueAt", "priority", "status"])
    .default("createdAt")
    .catch("createdAt"),
});

export type TicketListQuery = z.infer<typeof ticketListQuerySchema>;
