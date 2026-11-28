/** Thai display names and tag colours. Safe for client and server. */
import type {
  IncidentStatus,
  IpStatus,
  SeverityLevel,
  SystemStatus,
  SystemType,
} from "@/generated/prisma/enums";

export const SYSTEM_TYPE_LABELS: Readonly<Record<SystemType, string>> = {
  SERVER: "เครื่องแม่ข่าย",
  NETWORK_EQUIPMENT: "อุปกรณ์เครือข่าย",
  WIFI_ACCESS_POINT: "จุดกระจายสัญญาณ Wi-Fi",
  NETWORK_LINK: "วงจร/เส้นทางเครือข่าย",
  SERVICE: "บริการ",
};

export const SYSTEM_STATUS_LABELS: Readonly<Record<SystemStatus, string>> = {
  OPERATIONAL: "ใช้งานปกติ",
  DEGRADED: "ทำงานบางส่วน",
  DOWN: "ขัดข้อง",
  MAINTENANCE: "บำรุงรักษา",
  RETIRED: "เลิกใช้งาน",
};

export const SYSTEM_STATUS_COLORS: Readonly<Record<SystemStatus, string>> = {
  OPERATIONAL: "green",
  DEGRADED: "orange",
  DOWN: "red",
  MAINTENANCE: "gold",
  RETIRED: "default",
};

export const SEVERITY_LABELS: Readonly<Record<SeverityLevel, string>> = {
  LOW: "ต่ำ",
  MEDIUM: "ปานกลาง",
  HIGH: "สูง",
  CRITICAL: "วิกฤต",
};

export const SEVERITY_COLORS: Readonly<Record<SeverityLevel, string>> = {
  LOW: "default",
  MEDIUM: "blue",
  HIGH: "orange",
  CRITICAL: "red",
};

export const INCIDENT_STATUS_LABELS: Readonly<Record<IncidentStatus, string>> = {
  OPEN: "รับแจ้ง",
  INVESTIGATING: "กำลังตรวจสอบ",
  RESOLVED: "แก้ไขแล้ว",
  CLOSED: "ปิดเหตุ",
  CANCELLED: "ยกเลิก",
};

export const INCIDENT_STATUS_COLORS: Readonly<Record<IncidentStatus, string>> = {
  OPEN: "red",
  INVESTIGATING: "gold",
  RESOLVED: "purple",
  CLOSED: "green",
  CANCELLED: "default",
};

export const IP_STATUS_LABELS: Readonly<Record<IpStatus, string>> = {
  ASSIGNED: "ใช้งาน",
  RESERVED: "สำรองไว้",
};
