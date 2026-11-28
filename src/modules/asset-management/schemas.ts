import { z } from "zod";
import { AssetStatus, MaintenanceType } from "@/generated/prisma/enums";
import { codeSchema, nameSchema, optionalText, uuidSchema } from "@/modules/organization/schemas";
import {
  calendarDate,
  idParam,
  listParams,
  optionalDate,
  optionalId,
  optionalMoney,
  requiredText,
} from "@/modules/service-shared/schemas";

const assetDetails = {
  name: requiredText(2, 200, "ชื่อทรัพย์สิน"),
  categoryId: z.uuid("กรุณาเลือกหมวดหมู่"),
  propertyNumber: optionalText(64, "หมายเลขครุภัณฑ์ยาวเกินไป"),
  manufacturer: optionalText(120, "ชื่อผู้ผลิตยาวเกินไป"),
  model: optionalText(120, "ชื่อรุ่นยาวเกินไป"),
  serialNumber: optionalText(120, "serial number ยาวเกินไป"),
  specification: optionalText(1000, "คุณลักษณะยาวเกิน 1,000 ตัวอักษร"),
  purchaseDate: optionalDate,
  purchasePrice: optionalMoney,
  warrantyEndDate: optionalDate,
  note: optionalText(2000, "หมายเหตุยาวเกิน 2,000 ตัวอักษร"),
};

const custody = {
  departmentId: z.uuid("กรุณาเลือกหน่วยงาน"),
  locationId: optionalId,
  holderPersonnelId: optionalId,
};

export const assetUpdateSchema = z.object(assetDetails);
export const assetRegisterSchema = z.object({ ...assetDetails, ...custody });
export const assetTransferSchema = z.object({ ...custody, reason: z.string().max(500) });
export const assetStatusSchema = z.object({
  status: z.enum(AssetStatus, "สถานะไม่ถูกต้อง"),
  reason: z.string().max(500),
});

export const maintenanceFields = {
  type: z.enum(MaintenanceType, "ประเภทงานไม่ถูกต้อง"),
  title: requiredText(3, 200, "หัวข้องาน"),
  description: optionalText(2000, "รายละเอียดยาวเกิน 2,000 ตัวอักษร"),
  vendor: optionalText(200, "ชื่อผู้ให้บริการยาวเกินไป"),
  startedOn: calendarDate,
};

export const assetMaintenanceSchema = z.object({
  ...maintenanceFields,
  outOfService: z.boolean(),
  ticketId: optionalId,
});

export const completionSchema = z.object({
  completedOn: calendarDate,
  result: z.string().max(2000),
  cost: optionalMoney,
});

export const assetCompletionSchema = completionSchema.extend({
  resultingStatus: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["IN_STOCK", "IN_USE", "DAMAGED"]).optional(),
  ),
});

export const assetCategorySchema = z.object({
  code: codeSchema,
  name: nameSchema,
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  isActive: z.boolean(),
});

export const assetLocationSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  building: optionalText(160, "ชื่ออาคารยาวเกินไป"),
  floor: optionalText(32, "ชั้นยาวเกินไป"),
  room: optionalText(64, "เลขห้องยาวเกินไป"),
  isActive: z.boolean(),
});

export const assetListQuerySchema = z.object({
  ...listParams,
  status: z
    .enum({ ALL: "ALL", ...AssetStatus })
    .default("ALL")
    .catch("ALL"),
  categoryId: idParam,
  departmentId: idParam,
  locationId: idParam,
  sort: z
    .enum(["createdAt", "assetCode", "name", "warrantyEndDate"])
    .default("createdAt")
    .catch("createdAt"),
});

export type AssetListQuery = z.infer<typeof assetListQuerySchema>;
export { uuidSchema };
