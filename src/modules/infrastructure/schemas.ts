import { z } from "zod";
import {
  IncidentStatus,
  IpStatus,
  SeverityLevel,
  SystemStatus,
  SystemType,
} from "@/generated/prisma/enums";
import { codeSchema, nameSchema, optionalText } from "@/modules/organization/schemas";
import {
  bangkokDateTime,
  idParam,
  listParams,
  optionalId,
  requiredText,
} from "@/modules/service-shared/schemas";

const severity = z.enum(SeverityLevel, "ระดับความรุนแรงไม่ถูกต้อง");

export const systemSchema = z.object({
  code: codeSchema,
  name: requiredText(2, 200, "ชื่อระบบ"),
  type: z.enum(SystemType, "ประเภทระบบไม่ถูกต้อง"),
  status: z.enum(SystemStatus, "สถานะไม่ถูกต้อง"),
  criticality: severity,
  departmentId: z.uuid("กรุณาเลือกหน่วยงาน"),
  locationId: optionalId,
  assetId: optionalId,
  ownerPersonnelId: optionalId,
  hostSystemId: optionalId,
  hostname: optionalText(253, "hostname ยาวเกินไป"),
  operatingSystem: optionalText(120, "ชื่อระบบปฏิบัติการยาวเกินไป"),
  manufacturer: optionalText(120, "ชื่อผู้ผลิตยาวเกินไป"),
  model: optionalText(120, "ชื่อรุ่นยาวเกินไป"),
  serviceUrl: optionalText(500, "URL ยาวเกินไป"),
  ssid: optionalText(32, "SSID ยาวเกิน 32 ตัวอักษร"),
  description: optionalText(2000, "รายละเอียดยาวเกิน 2,000 ตัวอักษร"),
});

export const subnetSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  cidr: requiredText(3, 49, "เลขเครือข่าย"),
  gateway: optionalText(45, "gateway ยาวเกินไป"),
  vlanId: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce
      .number()
      .int()
      .min(1, "VLAN ต้องอยู่ระหว่าง 1–4094")
      .max(4094, "VLAN ต้องอยู่ระหว่าง 1–4094")
      .optional(),
  ),
  departmentId: z.uuid("กรุณาเลือกหน่วยงาน"),
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
  isActive: z.boolean(),
});

export const allocationSchema = z.object({
  address: requiredText(2, 45, "หมายเลข IP"),
  status: z.enum(IpStatus, "ประเภทการจอง IP ไม่ถูกต้อง"),
  systemId: optionalId,
  hostname: optionalText(253, "hostname ยาวเกินไป"),
  description: optionalText(500, "คำอธิบายยาวเกินไป"),
});

export const incidentReportSchema = z.object({
  systemId: z.uuid("กรุณาเลือกระบบ"),
  title: requiredText(3, 200, "หัวข้อ"),
  description: requiredText(3, 5000, "รายละเอียด"),
  severity,
  occurredAt: bangkokDateTime,
  impact: optionalText(2000, "ผลกระทบยาวเกิน 2,000 ตัวอักษร"),
  ownerPersonnelId: optionalId,
  ticketId: optionalId,
});

export const incidentResolveSchema = z.object({
  resolution: z.string().max(5000),
  resolvedAt: bangkokDateTime,
  rootCause: optionalText(5000, "สาเหตุยาวเกิน 5,000 ตัวอักษร"),
});

export const incidentUpdateSchema = z.object({
  severity,
  impact: optionalText(2000, "ผลกระทบยาวเกิน 2,000 ตัวอักษร"),
  ownerPersonnelId: optionalId,
});

export const systemListQuerySchema = z.object({
  ...listParams,
  order: z.enum(["asc", "desc"]).default("asc").catch("asc"),
  type: z
    .enum({ ALL: "ALL", ...SystemType })
    .default("ALL")
    .catch("ALL"),
  status: z
    .enum({ ALL: "ALL", ...SystemStatus })
    .default("ALL")
    .catch("ALL"),
  criticality: z
    .enum({ ALL: "ALL", ...SeverityLevel })
    .default("ALL")
    .catch("ALL"),
  departmentId: idParam,
  sort: z.enum(["code", "name", "criticality", "status"]).default("code").catch("code"),
});

export const incidentListQuerySchema = z.object({
  ...listParams,
  status: z
    .enum({ ALL: "ALL", ACTIVE: "ACTIVE", ...IncidentStatus })
    .default("ALL")
    .catch("ALL"),
  severity: z
    .enum({ ALL: "ALL", ...SeverityLevel })
    .default("ALL")
    .catch("ALL"),
  systemId: idParam,
  sort: z
    .enum(["occurredAt", "incidentNo", "severity", "status"])
    .default("occurredAt")
    .catch("occurredAt"),
});

export type SystemListQuery = z.infer<typeof systemListQuerySchema>;
export type IncidentListQuery = z.infer<typeof incidentListQuerySchema>;
