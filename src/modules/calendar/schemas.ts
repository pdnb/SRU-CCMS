import { z } from "zod";
import {
  CalendarCategory,
  CalendarVisibility,
  DutyType,
  MaintenanceInterval,
} from "@/generated/prisma/enums";
import { optionalText, uuidSchema } from "@/modules/organization/schemas";
import {
  bangkokDateTime,
  calendarDate,
  idParam,
  listParams,
  optionalDate,
  optionalId,
  optionalMoney,
  requiredText,
} from "@/modules/service-shared/schemas";

export const eventSchema = z.object({
  title: requiredText(3, 200, "ชื่อกิจกรรม"),
  description: optionalText(2000, "รายละเอียดยาวเกิน 2,000 ตัวอักษร"),
  category: z.enum(CalendarCategory, "กรุณาเลือกหมวดกิจกรรม"),
  visibility: z.enum(CalendarVisibility, "กรุณาเลือกผู้เห็นกิจกรรม"),
  departmentId: optionalId,
  startsAt: bangkokDateTime,
  endsAt: bangkokDateTime,
  allDay: z.boolean(),
  location: optionalText(200, "สถานที่ยาวเกิน 200 ตัวอักษร"),
});

export const dutySchema = z.object({
  personnelId: z.uuid("กรุณาเลือกบุคลากร"),
  type: z.enum(DutyType, "กรุณาเลือกประเภทเวร"),
  startsAt: bangkokDateTime,
  endsAt: bangkokDateTime,
  location: optionalText(200, "สถานที่ยาวเกิน 200 ตัวอักษร"),
  note: optionalText(1000, "หมายเหตุยาวเกิน 1,000 ตัวอักษร"),
});

/** One select offers assets and systems: `asset:<id>` or `system:<id>`. */
export const maintenanceTargetSchema = z
  .string()
  .regex(/^(asset|system):.+$/, "กรุณาเลือกทรัพย์สินหรือระบบ")
  .transform((value) => {
    const [kind, id] = value.split(":") as [string, string];
    return { kind, id };
  })
  .pipe(z.object({ kind: z.enum(["asset", "system"]), id: uuidSchema }))
  .transform(({ kind, id }) => (kind === "asset" ? { assetId: id } : { systemId: id }));

const scheduleDetails = {
  title: requiredText(3, 200, "ชื่อแผน"),
  description: optionalText(2000, "รายละเอียดยาวเกิน 2,000 ตัวอักษร"),
  assigneePersonnelId: optionalId,
  endDate: optionalDate,
};

export const scheduleSchema = z.object({
  ...scheduleDetails,
  intervalValue: z.coerce
    .number("กรุณาระบุรอบ")
    .int("รอบต้องเป็นจำนวนเต็ม")
    .min(1, "รอบต้องเป็นจำนวนเต็ม 1–365")
    .max(365, "รอบต้องเป็นจำนวนเต็ม 1–365"),
  intervalUnit: z.enum(MaintenanceInterval, "กรุณาเลือกหน่วยของรอบ"),
  firstDueDate: calendarDate,
});

export const scheduleChangeSchema = z.object(scheduleDetails);

export const occurrenceSchema = z.object({
  dueDate: calendarDate,
  completedOn: calendarDate,
  result: requiredText(2, 2000, "ผลการดำเนินการ"),
  cost: optionalMoney,
});

export const skipSchema = z.object({
  dueDate: calendarDate,
  reason: requiredText(3, 2000, "เหตุผล"),
});

export const scheduleListSchema = z.object({
  page: listParams.page,
  pageSize: listParams.pageSize,
  q: listParams.q,
  departmentId: idParam,
  sort: z.enum(["scheduleNo", "title", "firstDueDate"]).default("scheduleNo").catch("scheduleNo"),
  order: listParams.order,
});

export const monthParam = z
  .string()
  .regex(/^(20\d{2}|2100)-(0[1-9]|1[0-2])$/)
  .optional()
  .catch(undefined);

export const calendarQuerySchema = z.object({
  month: monthParam,
  departmentId: idParam,
  type: z.enum(["EVENT", "DUTY", "MAINTENANCE", "TASK", "MILESTONE"]).optional().catch(undefined),
});
