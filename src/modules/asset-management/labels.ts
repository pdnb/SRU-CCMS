/** Thai display names and tag colours. Safe for client and server. */
import type { AssetStatus, MaintenanceStatus, MaintenanceType } from "@/generated/prisma/enums";

export const ASSET_STATUS_LABELS: Readonly<Record<AssetStatus, string>> = {
  IN_STOCK: "พร้อมใช้ (คลัง)",
  IN_USE: "ใช้งานอยู่",
  UNDER_MAINTENANCE: "อยู่ระหว่างซ่อมบำรุง",
  DAMAGED: "ชำรุด",
  LOST: "สูญหาย",
  RETIRED: "จำหน่ายแล้ว",
};

export const ASSET_STATUS_COLORS: Readonly<Record<AssetStatus, string>> = {
  IN_STOCK: "cyan",
  IN_USE: "green",
  UNDER_MAINTENANCE: "gold",
  DAMAGED: "orange",
  LOST: "red",
  RETIRED: "default",
};

export const MAINTENANCE_TYPE_LABELS: Readonly<Record<MaintenanceType, string>> = {
  PREVENTIVE: "บำรุงรักษาเชิงป้องกัน",
  CORRECTIVE: "ซ่อมแก้ไข",
  INSPECTION: "ตรวจสภาพ",
  UPGRADE: "ปรับปรุง/เพิ่มอุปกรณ์",
};

export const MAINTENANCE_STATUS_LABELS: Readonly<Record<MaintenanceStatus, string>> = {
  OPEN: "กำลังดำเนินการ",
  COMPLETED: "เสร็จสิ้น",
  CANCELLED: "ยกเลิก",
};
