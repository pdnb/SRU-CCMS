# API — Phase 8: Integration และ Notifications

กติกาและเหตุผล: [ADR-0010](../architecture/adr/0010-integration-quality.md)

## Integration API `/api/v1`

สำหรับระบบภายนอก ยืนยันตัวด้วย header เดียว **ไม่รับ session cookie**

```
Authorization: Bearer sruccms_<43 ตัวอักษร>
```

ออกและเพิกถอนโทเค็นที่ `/system/api-tokens` (สิทธิ์ `system.api_tokens.manage`)
โทเค็นแสดงครั้งเดียว อายุ 1–365 วัน สิทธิ์ที่ใช้ได้คือ **ส่วนตัด** ของ scope ของโทเค็น
กับสิทธิ์และ data scope ปัจจุบันของบัญชีเจ้าของ และออกให้บัญชีที่มีสิทธิ์มากกว่าผู้ออกไม่ได้

| Method | Path | Scope | สิทธิ์ของเจ้าของ | ผลลัพธ์ |
|---|---|---|---|---|
| GET | `/api/v1/me` | `profile:read` | — | `id`, `displayName`, `scopes` |
| GET | `/api/v1/tickets` | `tickets:read` | อ่านหรือแจ้งเรื่อง | รายการตามการมองเห็น |
| GET | `/api/v1/tickets/{id}` | `tickets:read` | อ่านหรือแจ้งเรื่อง | รายละเอียด (ไม่มีความคิดเห็นและบันทึกภายใน) |
| POST | `/api/v1/tickets` | `tickets:create` | `helpdesk.tickets.create` | `201` พร้อมเรื่องที่สร้าง |
| GET | `/api/v1/tasks` | `tasks:read` | `work.tasks.read` | รายการตาม data scope |

### รูปแบบคำตอบ

```json
{ "data": [ ], "meta": { "page": 1, "pageSize": 20, "total": 0 } }
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "fields": { "title": "…" } } }
```

ทุกคำตอบเป็น `Cache-Control: no-store`

### Query ของรายการ

ใช้ชุดเดียวกับหน้าจอ: `page`, `pageSize`, `q`, `status`, `priority`, `departmentId`,
`sort`, `order` ค่าที่ไม่รู้จักถูกแทนด้วยค่าเริ่มต้น (เหมือนหน้าจอ)
`status` ค่าเริ่มต้นคือ `ALL`; tickets รับ `OPEN` เพิ่มเพื่อดูเฉพาะเรื่องที่ยังไม่สิ้นสุด

### สร้างเรื่องแจ้ง

`Content-Type: application/json` ขนาดไม่เกิน 32 KB

| ฟิลด์ | บังคับ | หมายเหตุ |
|---|---|---|
| `title` | ใช่ | 3–200 ตัวอักษร |
| `description` | ใช่ | 3–5000 ตัวอักษร |
| `categoryId` | ใช่ | UUID ของหมวดเรื่องแจ้ง |
| `priority` | ใช่ | `LOW`, `NORMAL`, `HIGH`, `URGENT` |
| `location`, `contactName`, `contactPhone`, `assetId` | ไม่ | `assetId` ต้องเป็นทรัพย์สินที่เจ้าของโทเค็นเห็น |

API ยังไม่มี idempotency key: ถ้า client ส่งซ้ำจะได้สองเรื่อง

### รหัสสถานะ

| HTTP | `code` | ความหมาย |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | ข้อมูลไม่ถูกต้อง |
| 401 | `UNAUTHENTICATED` | ไม่มีโทเค็น ผิด หมดอายุ ถูกเพิกถอน หรือบัญชีถูกปิด |
| 403 | `INSUFFICIENT_SCOPE`, `FORBIDDEN` | scope หรือสิทธิ์ของเจ้าของไม่พอ |
| 404 | `TICKET_NOT_FOUND` | ไม่มี หรือมองไม่เห็น |
| 413 / 415 | `FILE_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` | body ใหญ่เกินหรือไม่ใช่ JSON |
| 429 | `RATE_LIMITED` | ดู header `Retry-After` |

Rate limit: 120 ครั้ง/นาที ต่อโทเค็น และ 20 ครั้ง/5 นาที ต่อ IP สำหรับคำขอที่ยืนยันตัวไม่ผ่าน
ถ้า Redis ล่ม rate limit จะ **fail open** (บันทึก warning)

> รหัส `FILE_TOO_LARGE` ของ 413 ใช้ตัวอ่าน body ร่วมกับการอัปโหลด

## หน้าจอ

| Path | สิทธิ์ |
|---|---|
| `/notifications`, `/notifications/settings` | ผู้ใช้ที่เข้าสู่ระบบ (เห็นเฉพาะของตนเอง) |
| `/system/settings` | `system.settings.manage` |
| `/system/api-tokens` | `system.api_tokens.manage` |

## Server Actions (7)

| Action | สิทธิ์ | ฟิลด์ |
|---|---|---|
| `openNotificationAction` | เจ้าของ | `notificationId` |
| `markAllReadAction` | เจ้าของ | — |
| `saveEmailPreferencesAction` | เจ้าของ (user id มาจาก session เท่านั้น) | `TASK`, `TICKET`, `WORKLOAD`, `MAINTENANCE` |
| `saveNotificationSettingsAction` | `system.settings.manage` scope `ALL` | `emailEnabled`, หมวด, `dueSoonDays` (1–30) |
| `retryDeliveryAction` | `system.settings.manage` scope `ALL` | `deliveryId` |
| `createApiTokenAction` | `system.api_tokens.manage` scope `ALL` | `name`, `userId`, `scopes`, `expiresInDays` |
| `revokeApiTokenAction` | `system.api_tokens.manage` scope `ALL` | `tokenId` |

## ข้อจำกัดการอัปโหลด

Route อัปโหลดไฟล์ 3 ตัว (งาน, ticket, หลักฐานภาระงาน) จำกัด 30 ครั้ง/10 นาที ต่อบัญชี
เกินแล้วตอบ `429 UPLOAD_RATE_LIMITED`

## เหตุการณ์ที่แจ้งเตือน

| ประเภท | ผู้รับ |
|---|---|
| `TASK_ASSIGNED` | ผู้ได้รับมอบหมายใหม่ (งานร่างแจ้งตอนเผยแพร่) |
| `TASK_SUBMITTED` | ผู้ที่อนุมัติขั้นที่รออยู่ได้จริง |
| `TASK_RETURNED`, `TASK_CANCELLED` | ผู้รับผิดชอบ |
| `TASK_COMPLETED` | ผู้รับผิดชอบและผู้สร้าง |
| `TASK_DUE_SOON`, `TASK_OVERDUE` | ผู้รับผิดชอบ (ตามกำหนด) |
| `TICKET_CREATED`, `TICKET_ESCALATED` | ผู้จัดการเรื่องของหน่วยนั้น |
| `TICKET_ASSIGNED`, `TICKET_REOPENED` | ผู้รับผิดชอบ |
| `TICKET_RESOLVED` | ผู้แจ้ง |
| `TICKET_CLOSED` | ผู้แจ้งและผู้รับผิดชอบ |
| `TICKET_COMMENTED` | ผู้แจ้งและผู้รับผิดชอบ; บันทึกภายในไม่ถึงผู้แจ้ง |
| `TICKET_SLA_BREACHED` | ผู้รับผิดชอบและผู้จัดการ |
| `WORKLOAD_SUBMITTED` | ผู้ที่ตรวจรับรายการนั้นได้ |
| `WORKLOAD_DECIDED` | เจ้าของบันทึก |
| `MAINTENANCE_DUE` | ผู้รับผิดชอบแผน; ถ้าไม่มี แจ้งผู้จัดการแผน |

ผู้กระทำเองและบัญชีที่ปิดใช้งานไม่ได้รับ

## Worker

```bash
pnpm worker          # ต้องมี DATABASE_URL, REDIS_URL, AUTH_SECRET และ SMTP_* ชุดเดียวกับเว็บ
pnpm worker:health   # exit 0 เมื่อ relay ทำงานภายใน 90 วินาทีล่าสุด
```

| คิว | งาน | รอบ |
|---|---|---|
| `ccms-mail` | `deliver`, `password-reset` (พร้อมกัน 5) | ตามที่เข้าคิว |
| `ccms-relay` | `relay` + heartbeat | 15 วินาที |
| `ccms-schedule` | `reminders` | 15 นาที |
| `ccms-schedule` | `cleanup` | 24 ชั่วโมง |

Redis ที่ใช้กับ BullMQ ต้องตั้ง `maxmemory-policy noeviction`
