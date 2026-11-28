# API — Phase 6: Project, Budget & Workload

กติกาและเหตุผล: [ADR-0008](../architecture/adr/0008-project-budget-workload.md)

## Route Handlers

| Method | Path | สิทธิ์ | ผลลัพธ์ |
|---|---|---|---|
| POST | `/api/workload-records/{recordId}/evidence` | เจ้าของบันทึกที่มี `workload.records.record`, บันทึกเป็น DRAFT/RETURNED และรอบ OPEN | 201 `{ id }` |
| GET | `/api/workload-evidence/{evidenceId}` | ผู้ที่มองเห็นบันทึก | ไฟล์ (บังคับดาวน์โหลด) |

- `POST` เป็น `multipart/form-data` ฟิลด์ `file`; header `Origin` ต้องตรงกับ host
- เพดาน 10 MB, 20 ไฟล์ต่อบันทึก; ตรวจนามสกุลกับเนื้อหาไฟล์เหมือน Phase 4
- ตอบ `401` ไม่ได้เข้าสู่ระบบ, `403` ไม่ใช่เจ้าของ/ข้าม origin/ต้องเปลี่ยนรหัสผ่านก่อน,
  `404` ไม่พบหรือมองไม่เห็น, `409` บันทึกหรือรอบไม่เปิดให้แก้ หรือครบจำนวนไฟล์,
  `413` ไฟล์ใหญ่เกิน, `500` ไฟล์ที่เก็บไว้ไม่ตรง checksum
- proxy ตรวจเพียงการเข้าสู่ระบบ สิทธิ์และขอบเขตตรวจใน Route Handler/service

## Server Actions

ทุกตัวตรวจ session และ permission จากฐานข้อมูล แล้ว service ตรวจขอบเขตข้อมูลอีกชั้น
คืน `ActionState` หรือ redirect หลังสร้างระเบียน
จำนวนเงินและปริมาณรับเป็นข้อความทศนิยมไม่เกิน 2 ตำแหน่ง (เงินใส่ `,` คั่นหลักได้)
วันที่เป็น `YYYY-MM-DD`

### Budget (`modules/project-budget/actions/budget-actions.ts`)

| Action | Permission | ฟิลด์หลัก |
|---|---|---|
| `createBudgetPlanAction` | `budget.plans.manage` | `code`, `name`, `fiscalYearId`, `departmentId`, `fundingSource`, `fundingSourceName`, `totalAmount`, `note` |
| `updateBudgetPlanAction` | `budget.plans.manage` | `planId` + ชุดเดียวกับการสร้าง |
| `setBudgetPlanStatusAction` | `budget.plans.manage` | `planId`, `status` |
| `createBudgetItemAction` | `budget.plans.manage` | `planId`, `categoryId`, `projectId`, `name`, `initialAmount` |
| `updateBudgetItemAction` | `budget.plans.manage` | `planId`, `itemId`, `categoryId`, `projectId`, `name` |
| `adjustAllocationAction` | `budget.plans.manage` | `itemId`, `direction` (`ALLOCATION`/`REDUCTION`), `amount`, `description` |
| `transferBudgetAction` | `budget.plans.manage` | `fromItemId`, `toItemId`, `amount`, `description` |
| `recordExpenditureAction` | `budget.expenditures.record` | `itemId`, `amount`, `transactionDate`, `documentNo`, `description` |
| `reverseExpenditureAction` | `budget.plans.manage` | `transactionId`, `reason` |
| `saveBudgetCategoryAction` | `budget.categories.manage` + scope `ALL` | `categoryId` (เมื่อแก้), `code`, `name`, `sortOrder`, `isActive` |

`planId` ในฟอร์มของรายการใช้เพื่อ refresh หน้าเท่านั้น สิทธิ์ตรวจจากแผนที่รายการสังกัดจริง

### การวางแผนและผลโครงการ (`project-planning-actions.ts`)

ทุกตัวใช้ `work.projects.manage` และขอบเขตหน่วยงานของโครงการ

| Action | ฟิลด์หลัก |
|---|---|
| `setProjectObjectiveAction` | `projectId`, `objective` |
| `addMilestoneAction` | `projectId`, `name`, `dueDate` |
| `updateMilestoneAction` | `milestoneId`, `name`, `dueDate`, `completedOn` |
| `removeMilestoneAction` | `milestoneId` |
| `saveProjectResultAction` | `projectId`, `summary`, `outputs`, `problems`, `recommendations` |

### ภาระงาน (`modules/personnel-workload/actions`)

| Action | Permission | ฟิลด์หลัก |
|---|---|---|
| `createRecordAction` | `workload.records.record` | `periodId`, `itemId`, `activityDate`, `title`, `description`, `quantity` |
| `updateRecordAction` | `workload.records.record` (เจ้าของ) | `recordId` + ชุดเดียวกับการสร้าง |
| `submitRecordAction`, `cancelRecordAction` | `workload.records.record` (เจ้าของ) | `recordId` |
| `deleteEvidenceAction` | `workload.records.record` (เจ้าของ) | `recordId`, `evidenceId` |
| `decideRecordAction` | `workload.records.verify` | `recordId`, `approvalId`, `decision` (`VERIFY`/`RETURN`/`REJECT`), `comment` |
| `saveWorkloadCategoryAction`, `saveWorkloadGroupAction`, `saveWorkloadItemAction`, `saveWorkloadPeriodAction`, `setWorkloadPeriodStatusAction` | `workload.config.manage` + scope `ALL` | `id` (เมื่อแก้) และฟิลด์ของแต่ละระดับ |

`decideRecordAction` ต้องส่ง `approvalId` ของการส่งรอบที่ผู้ตรวจเปิดดู
หากมีการตรวจหรือส่งใหม่แล้ว คำขอจะถูกปฏิเสธ

## หน้าจอ

| Path | สิทธิ์ |
|---|---|
| `/budget/plans`, `/budget/plans/{id}`, `/budget/reports` | `budget.plans.read` |
| `/budget/plans/new` | `budget.plans.manage` |
| `/budget/categories` | `budget.categories.manage` |
| `/workload/records`, `/workload/records/{id}`, `/workload/reports` | `record`, `read` หรือ `verify` ใดข้อหนึ่ง |
| `/workload/records/new` | `workload.records.record` |
| `/workload/review` | `workload.records.verify` |
| `/workload/settings` | `workload.config.manage` |
| `/work/projects/{id}` (ส่วนแผน ผล และงบ) | `work.projects.read`; ส่วนงบต้องมี `budget.plans.read` |

รายงานรับ query `periodId`, `personnelId`, `departmentId` (ภาระงาน)
และ `fiscalYearId`, `departmentId` (งบประมาณ)
