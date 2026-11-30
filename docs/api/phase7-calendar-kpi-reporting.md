# API — Phase 7: Calendar, KPI & Reporting

กติกาและเหตุผล: [ADR-0009](../architecture/adr/0009-calendar-kpi-reporting.md)

## Route Handler

| Method | Path | สิทธิ์ | ผลลัพธ์ |
|---|---|---|---|
| GET | `/api/reports/{key}/export` | `reports.export` + สิทธิ์ของรายงาน | ไฟล์ (บังคับดาวน์โหลด, `no-store`) |

`key`: `executive`, `tasks`, `tickets`, `maintenance`, `budget`, `personnel`, `kpi`

| Query | ใช้กับ | หมายเหตุ |
|---|---|---|
| `format` | ทุกรายงาน | `xlsx` หรือ `pdf` |
| `fiscalYearId` | ทุกรายงาน | **จำเป็น** |
| `departmentId` | ทุกรายงาน | รวมหน่วยย่อย; ไม่ขยายสิทธิ์การมองเห็น |
| `status` | `tasks`, `tickets`, `maintenance` | ค่าที่ไม่รู้จัก หรือใช้กับรายงานอื่น ตอบ 400 |
| `periodId` | `kpi` | รอบ KPI ของปีที่เลือกและไม่ใช่ร่าง; รายงานอื่นไม่ใช้ |
| `sort`, `order` | ทุกรายงาน | `sort` เป็นชื่อคอลัมน์ของรายงาน; ชื่อที่ไม่มีใช้ลำดับปกติ |

- ตัวกรองถูก parse ด้วยฟังก์ชันเดียวกับหน้าจอ (`parseReportFilters`) และสร้างข้อมูลด้วย
  `buildReport` ตัวเดียวกัน ตัวกรองที่ผิดรูปแบบหรือส่งซ้ำ **เป็น error ไม่ถูกเมินเงียบ ๆ**
- ตอบ `400` (`VALIDATION_ERROR`, `INVALID_FILTER`, `INVALID_FORMAT`), `401`,
  `403` (ไม่มีสิทธิ์/ต้องเปลี่ยนรหัสผ่านก่อน), `404` (`REPORT_NOT_FOUND`),
  `422` (`TOO_MANY_ROWS` เกิน 5,000 แถว)
- การดาวน์โหลดที่สำเร็จลง audit `report.exported` พร้อมรายงาน รูปแบบ ตัวกรอง และจำนวนแถว
- proxy ตรวจเพียงการเข้าสู่ระบบ สิทธิ์ตรวจใน Route Handler/service
- ชื่อไฟล์ `sru-ccms-{key}-{ปีงบประมาณ}.{format}`

## Server Actions (18)

ทุกตัวตรวจ session และ permission จากฐานข้อมูล แล้ว service ตรวจขอบเขตข้อมูลอีกชั้น
คืน `ActionState` หรือ redirect หลังสร้างระเบียน · วันที่ `YYYY-MM-DD` ·
วันเวลา `YYYY-MM-DDTHH:mm` หมายถึง Asia/Bangkok · ตัวเลขเป็นข้อความทศนิยมไม่เกิน 2 ตำแหน่ง

### ปฏิทินและเวร (`modules/calendar/actions/calendar-actions.ts`)

| Action | Permission | ฟิลด์หลัก |
|---|---|---|
| `createEventAction` | `calendar.events.manage` | `title`, `category`, `visibility`, `departmentId`, `startsAt`, `endsAt`, `allDay`, `location`, `description` |
| `updateEventAction` | `calendar.events.manage` | `eventId` + ชุดเดียวกับการสร้าง |
| `cancelEventAction` | `calendar.events.manage` | `eventId`, `reason` |
| `createDutyAction` | `calendar.duties.manage` | `personnelId`, `type`, `startsAt`, `endsAt`, `location`, `note` |
| `cancelDutyAction` | `calendar.duties.manage` | `dutyId`, `reason` |

### บำรุงรักษาเชิงป้องกัน (`maintenance-actions.ts`)

| Action | Permission | ฟิลด์หลัก |
|---|---|---|
| `createScheduleAction` | `maintenance.schedules.manage` | `title`, `target` (`asset:{id}` / `system:{id}`), `intervalValue`, `intervalUnit`, `firstDueDate`, `endDate`, `assigneePersonnelId`, `description` |
| `updateScheduleAction` | `maintenance.schedules.manage` | `scheduleId`, `title`, `description`, `assigneePersonnelId`, `endDate` (เว้นว่าง = ไม่มีวันสิ้นสุด) |
| `recordOccurrenceAction` | `maintenance.schedules.perform` (ผู้รับผิดชอบ) หรือ `manage` | `scheduleId`, `dueDate`, `completedOn`, `result`, `cost` |
| `skipOccurrenceAction` | `maintenance.schedules.manage` | `scheduleId`, `dueDate`, `reason` |

### KPI (`modules/kpi/actions/kpi-actions.ts`)

| Action | Permission | ฟิลด์หลัก |
|---|---|---|
| `saveKpiCategoryAction`, `saveKpiDefinitionAction`, `saveKpiPeriodAction` | `kpi.config.manage` + scope `ALL` | `id` (เมื่อแก้) และฟิลด์ของแต่ละระดับ |
| `setKpiPeriodStatusAction` | `kpi.config.manage` + scope `ALL` | `periodId`, `status` |
| `createTargetAction` | `kpi.targets.manage` | `definitionId`, `periodId`, `departmentId` (ว่าง = ทั้งองค์กร), `targetValue`, `warningValue`, `note` |
| `updateTargetAction` | `kpi.targets.manage` | `targetId`, `targetValue`, `warningValue`, `note` |
| `recordResultAction` | `kpi.results.record` | `targetId`, `actualValue`, `note` (เฉพาะตัวชี้วัดกรอกเอง) |
| `confirmResultAction` | `kpi.results.confirm` | `targetId` |
| `reopenResultAction` | `kpi.results.confirm` | `targetId`, `reason` |

## หน้าจอ

| Path | สิทธิ์ |
|---|---|
| `/calendar`, `/calendar/events/{id}`, `/calendar/duties` | `calendar.events.read` |
| `/calendar/events/new` | `calendar.events.manage` |
| `/calendar/duties/new` | `calendar.duties.manage` |
| `/maintenance/schedules`, `/maintenance/schedules/{id}` | `maintenance.schedules.read` |
| `/maintenance/schedules/new` | `maintenance.schedules.manage` |
| `/kpi/targets`, `/kpi/targets/{id}` | `kpi.reports.read` |
| `/kpi/targets/new` | `kpi.targets.manage` |
| `/kpi/settings` | `kpi.config.manage` |
| `/reports/executive` | `reports.executive.view` (scope `ALL`/`DEPARTMENT`) |
| `/reports`, `/reports/{key}` | `reports.operational.view` หรือ `kpi.reports.read` และสิทธิ์ของรายงาน |

หน้า `/calendar` รับ `month` (`YYYY-MM`), `type`, `departmentId`
