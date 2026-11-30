/** What an API token may be used for. Pure: shared by services and pages. */
export const API_SCOPES = ["profile:read", "tickets:read", "tickets:create", "tasks:read"] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export const API_SCOPE_LABELS: Record<ApiScope, string> = {
  "profile:read": "อ่านข้อมูลบัญชีเจ้าของโทเค็น",
  "tickets:read": "อ่านเรื่องแจ้งปัญหา",
  "tickets:create": "สร้างเรื่องแจ้งปัญหา",
  "tasks:read": "อ่านงานและภารกิจ",
};

export const MAX_TOKEN_DAYS = 365;
