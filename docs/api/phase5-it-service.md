# API — Phase 5: IT Service & Asset Management

กติกาและเหตุผล: [ADR-0007](../architecture/adr/0007-it-service-asset-management.md)

## Route Handlers

| Method | Path | สิทธิ์ | ผลลัพธ์ |
|---|---|---|---|
| POST | `/api/tickets/{ticketId}/attachments` | ผู้แจ้ง, ผู้รับผิดชอบ หรือผู้จัดการเรื่อง และเรื่องยังไม่สิ้นสุด | 201 `{ id }` |
| GET | `/api/ticket-attachments/{attachmentId}` | ผู้ที่มองเห็น ticket | ไฟล์ (บังคับดาวน์โหลด) |

- `POST` เป็น `multipart/form-data` ฟิลด์ `file`; header `Origin` ต้องตรงกับ host
- เพดาน 10 MB, 30 ไฟล์ต่อเรื่อง; ชนิดไฟล์ตรวจเหมือน Phase 4
- ตอบ `401` ไม่ได้เข้าสู่ระบบ, `403` ไม่มีสิทธิ์/ข้าม origin, `404` ไม่พบหรือมองไม่เห็น,
  `409` เรื่องสิ้นสุดแล้ว, `413` ไฟล์ใหญ่เกิน, `500` ไฟล์ที่เก็บไว้ไม่ตรง checksum

## Server Actions

ทุกตัวตรวจ session และ permission จากฐานข้อมูล แล้ว service ตรวจขอบเขตข้อมูลอีกชั้น
คืน `ActionState` (`success` / `error` พร้อมข้อความ) หรือ redirect หลังสร้างระเบียน
"ใดข้อหนึ่ง" หมายถึงมีสิทธิ์ใดในรายการก็ผ่านด่านแรก

### Helpdesk (`modules/helpdesk/actions`)

| Action | Permission |
|---|---|
| `createTicketAction` | `helpdesk.tickets.create` |
| `assignTicketAction`, `reclassifyTicketAction`, `closeWithoutConfirmationAction` | `helpdesk.tickets.manage` |
| `startTicketAction`, `pauseTicketAction`, `resumeTicketAction`, `resolveTicketAction` | `helpdesk.tickets.work` (เฉพาะผู้รับผิดชอบ) |
| `escalateTicketAction` | `work` หรือ `manage` ใดข้อหนึ่ง |
| `cancelTicketAction` | `create` หรือ `manage` (ผู้แจ้งถอนได้ขณะ NEW) |
| `confirmTicketAction`, `rejectResolutionAction` | ด่านแรก `create`/`work`/`manage`; service ยอมเฉพาะผู้แจ้ง |
| `addTicketCommentAction`, `deleteTicketAttachmentAction` | `create`/`work`/`manage` และเป็นผู้เกี่ยวข้อง |
| `saveTicketCategoryAction`, `saveSlaPolicyAction` | `helpdesk.config.manage` + scope `ALL` |

### Asset (`modules/asset-management/actions`)

| Action | Permission |
|---|---|
| `registerAssetAction`, `updateAssetAction`, `setAssetStatusAction` | `assets.registry.manage` |
| `transferAssetAction` | `assets.registry.transfer` (ครอบคลุมต้นทางและปลายทาง) |
| `openAssetMaintenanceAction`, `completeAssetMaintenanceAction`, `cancelAssetMaintenanceAction` | `assets.maintenance.manage` |
| `saveAssetCategoryAction`, `saveAssetLocationAction` | `assets.reference.manage` + scope `ALL` |

### Laboratory (`modules/laboratory/actions`)

| Action | Permission |
|---|---|
| `saveLaboratoryAction`, `installDeviceAction`, `removeDeviceAction` | `labs.rooms.manage` |
| `recordInspectionAction`, `recordUsageAction`, `cancelUsageAction` | `labs.rooms.inspect` (ผู้ดูแลห้องหรือครอบคลุมหน่วยงาน) |

### Infrastructure (`modules/infrastructure/actions`)

| Action | Permission |
|---|---|
| `saveSystemAction`, `saveSubnetAction`, `allocateIpAction`, `releaseIpAction` | `infrastructure.systems.manage` |
| `openSystemMaintenanceAction`, `completeSystemMaintenanceAction`, `cancelSystemMaintenanceAction` | `infrastructure.systems.manage` |
| `reportIncidentAction` | `infrastructure.incidents.report` |
| `addIncidentNoteAction`, `investigateIncidentAction`, `resolveIncidentAction`, `reopenIncidentAction` | `incidents.report` หรือ `incidents.manage` |
| `closeIncidentAction`, `cancelIncidentAction`, `updateIncidentAction` | `infrastructure.incidents.manage` |

เวลาจากฟอร์ม `datetime-local` ตีความเป็น Asia/Bangkok และเก็บเป็น UTC

## บทบาทตั้งต้น

| บทบาท | สิทธิ์ Phase 5 |
|---|---|
| SUPER_ADMIN | ทั้งหมด 17 รายการ |
| DIRECTOR, DEPUTY_DIRECTOR, DEPARTMENT_HEAD | ทั้งหมดยกเว้น `helpdesk.config.manage`, `assets.reference.manage` |
| TEAM_LEADER | สิทธิ์ของ STAFF + `helpdesk.tickets.manage` |
| STAFF | ticket create/read/work, asset read, lab read/inspect, infra read, incident report |
| AUDITOR | ticket, asset, lab, infra (read) |
| SERVICE_USER | `helpdesk.tickets.create` |

## หน้าจอ

| Path | สิทธิ์เข้าถึง |
|---|---|
| `/helpdesk/tickets`, `/helpdesk/tickets/{id}` | `helpdesk.tickets.create` หรือ `read` |
| `/helpdesk/tickets/new` | `helpdesk.tickets.create` |
| `/helpdesk/settings` | `helpdesk.config.manage` |
| `/assets/registry`, `/assets/registry/{id}`, `/assets/reports` | `assets.registry.read` |
| `/assets/registry/new` | `assets.registry.manage` |
| `/assets/settings` | `assets.reference.manage` |
| `/laboratories/rooms`, `/laboratories/rooms/{id}` | `labs.rooms.read` |
| `/laboratories/rooms/new` | `labs.rooms.manage` |
| `/infrastructure/{systems,incidents,subnets}` และหน้ารายละเอียด | `infrastructure.systems.read` |
| `/infrastructure/{systems,subnets}/new` | `infrastructure.systems.manage` |
| `/infrastructure/incidents/new` | `infrastructure.incidents.report` |
