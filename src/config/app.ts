/**
 * Central application configuration.
 * Values that are secrets or environment-specific belong in env validation,
 * not here.
 */
export const appConfig = {
  code: "SRU-CCMS",
  name: "SRU-CCMS",
  nameTh: "ระบบบริหารจัดการศูนย์คอมพิวเตอร์",
  organizationTh: "มหาวิทยาลัยราชภัฏสุราษฎร์ธานี",
  organizationEn: "Suratthani Rajabhat University",
  unitTh: "ศูนย์คอมพิวเตอร์",
  version: "0.9.0",
  defaultLocale: "th-TH",
  timeZone: "Asia/Bangkok",
} as const;

export type AppConfig = typeof appConfig;
