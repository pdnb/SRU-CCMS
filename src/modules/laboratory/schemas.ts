import { z } from "zod";
import { InspectionResult, LabStatus } from "@/generated/prisma/enums";
import { codeSchema, nameSchema, optionalText } from "@/modules/organization/schemas";
import {
  bangkokDateTime,
  calendarDate,
  idParam,
  listParams,
  optionalId,
  requiredText,
} from "@/modules/service-shared/schemas";

const count = (label: string, max: number) =>
  z.coerce
    .number(`กรุณาระบุ${label}`)
    .int(`${label}ต้องเป็นจำนวนเต็ม`)
    .min(0, `${label}ต้องไม่ติดลบ`)
    .max(max, `${label}มากเกินไป`);

export const laboratorySchema = z.object({
  code: codeSchema,
  name: nameSchema,
  departmentId: z.uuid("กรุณาเลือกหน่วยงาน"),
  locationId: z.uuid("กรุณาเลือกสถานที่ของห้อง"),
  caretakerPersonnelId: optionalId,
  capacity: count("จำนวนที่นั่ง", 1000),
  description: optionalText(2000, "รายละเอียดยาวเกิน 2,000 ตัวอักษร"),
  status: z.enum(LabStatus, "สถานะห้องไม่ถูกต้อง"),
});

export const installDeviceSchema = z.object({
  assetId: z.uuid("กรุณาเลือกทรัพย์สิน"),
  position: requiredText(1, 32, "ตำแหน่งติดตั้ง"),
});

export const inspectionSchema = z.object({
  inspectedOn: calendarDate,
  result: z.enum(InspectionResult, "ผลการตรวจไม่ถูกต้อง"),
  computersTotal: count("จำนวนเครื่องทั้งหมด", 10_000),
  computersWorking: count("จำนวนเครื่องที่ใช้งานได้", 10_000),
  notes: optionalText(2000, "บันทึกยาวเกิน 2,000 ตัวอักษร"),
});

export const usageSchema = z.object({
  startsAt: bangkokDateTime,
  endsAt: bangkokDateTime,
  purpose: requiredText(3, 300, "วัตถุประสงค์"),
  userGroup: optionalText(200, "กลุ่มผู้ใช้ยาวเกินไป"),
  attendeeCount: count("จำนวนผู้ใช้", 10_000),
});

export const labListQuerySchema = z.object({
  ...listParams,
  order: z.enum(["asc", "desc"]).default("asc").catch("asc"),
  status: z
    .enum({ ALL: "ALL", ...LabStatus })
    .default("ALL")
    .catch("ALL"),
  departmentId: idParam,
  sort: z.enum(["code", "name", "capacity"]).default("code").catch("code"),
});

export type LabListQuery = z.infer<typeof labListQuerySchema>;
