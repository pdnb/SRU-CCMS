# API — Phase 4: Work Management

กติกาเชิงออกแบบ: [ADR-0006](../architecture/adr/0006-work-management.md)

ทุก endpoint และ Server Action ยืนยันตัวตนและตรวจสิทธิ์จากฐานข้อมูลทุกครั้ง
ขอบเขตข้อมูลของแต่ละ permission คำนวณจากบทบาทที่ให้ permission นั้นเท่านั้น

## Route Handlers

### `POST /api/tasks/{taskId}/attachments`

`multipart/form-data`: `file` (หนึ่งไฟล์), `kind` = `EVIDENCE` | `GENERAL`

| สถานะ | ความหมาย |
|---|---|
| 201 | `{ "id": "<attachment id>" }` |
| 400 | ฟอร์มผิดรูปแบบ, ชนิดไฟล์ไม่อนุญาต, เนื้อหาไม่ตรงนามสกุล, ไฟล์ว่าง |
| 401 | ไม่ได้เข้าสู่ระบบ |
| 403 | ต่าง origin, ไม่มีสิทธิ์แนบ, บัญชีต้องเปลี่ยนรหัสผ่าน |
| 404 | ไม่พบงาน หรือมองไม่เห็นงาน |
| 409 | งานถูกล็อก (อยู่ระหว่างตรวจ/สิ้นสุด) หรือเกิน 30 ไฟล์ต่องาน |
| 413 | เกิน 10 MB |

- **CSRF:** header `Origin` ต้องตรงกับ host ที่เรียก (`X-Forwarded-Host` หรือ `Host`)
- ชนิดที่รับ: `pdf, png, jpg, jpeg, gif, webp, docx, xlsx, pptx, txt, csv`
  ตรวจ magic bytes; เอกสาร Office ที่มี `vbaProject.bin` ถูกปฏิเสธ
- MIME type ที่บันทึกกำหนดโดยระบบ ไม่ใช้ค่าจากเบราว์เซอร์

### `GET /api/attachments/{attachmentId}`

ดาวน์โหลดไฟล์ผ่านระบบเท่านั้น (ไม่เปิด URL ของ storage)

- 200 พร้อม `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`,
  `Cache-Control: private, no-store`
- 401 / 403 / 404 (ไม่พบ, ถูกลบ, หรือไม่มีสิทธิ์ดูงาน)
- 500 `ATTACHMENT_CORRUPTED` เมื่อ SHA-256 ของไฟล์ไม่ตรงกับที่บันทึกตอนอัปโหลด

## Server Actions

อยู่ที่ `src/modules/work-management/actions/` คืน `ActionState`; action ที่สร้างข้อมูลจะ redirect

| Action | Permission | เงื่อนไขเพิ่มเติม |
|---|---|---|
| `createTaskAction` | `work.tasks.create` | หน่วยงาน/ทีมอยู่ในขอบเขต; มอบหมายต้องมี `work.tasks.assign` |
| `updateTaskAction` | `work.tasks.update` | ครอบคลุมทั้งหน่วยเดิมและใหม่; งานไม่ถูกล็อก |
| `publishTaskAction` | `work.tasks.update` | สถานะ DRAFT |
| `cancelTaskAction` | `work.tasks.update` | ต้องมีเหตุผล |
| `addDependencyAction` / `removeDependencyAction` | `work.tasks.update` | กันวนกลับ; ต้องมองเห็นงานทั้งสอง |
| `setAssigneesAction` | `work.tasks.assign` | ผู้รับมอบ ACTIVE และอยู่ในขอบเขต; ต้องมีผู้รับผิดชอบหลัก |
| `startTaskAction` / `pauseTaskAction` | `work.tasks.report` | เป็นผู้รับผิดชอบ |
| `reportProgressAction` | `work.tasks.report` | เป็นผู้รับผิดชอบ; สถานะ IN_PROGRESS |
| `submitTaskAction` | `work.tasks.report` | ผู้รับผิดชอบหลัก; หลักฐานครบ |
| `addCommentAction` | `work.tasks.comment` | มองเห็นงาน |
| `startReviewAction` / `decideApprovalAction` | `work.tasks.review` | เป็นผู้อนุมัติของขั้นปัจจุบัน |
| `deleteAttachmentAction` | `work.tasks.report` หรือ `work.tasks.update` | ผู้อัปโหลดหรือผู้ดูแลงาน; ไม่ถูกล็อก |
| `createWorkPlanAction` / `updateWorkPlanAction` / `setWorkPlanStatusAction` | `work.plans.manage` | scope ALL หรือ DEPARTMENT |
| `createProjectAction` / `updateProjectAction` / `setProjectStatusAction` | `work.projects.manage` | scope ALL หรือ DEPARTMENT |
| `createWorkflowAction` / `updateWorkflowAction` | `work.workflows.manage` | 1–5 ขั้น; บทบาทที่ระบุต้องมี `work.tasks.review` |

## รหัสข้อผิดพลาดสำคัญ

| Code | ความหมาย |
|---|---|
| `TASK_NOT_FOUND` | ไม่พบ หรืออยู่นอกการมองเห็น |
| `INVALID_TASK_STATUS` | สถานะไม่รองรับการดำเนินการ |
| `TASK_LOCKED` | เนื้อหาถูกล็อกระหว่างตรวจหรือหลังสิ้นสุด |
| `PRIMARY_REQUIRED` / `PRIMARY_ONLY` | กติกาผู้รับผิดชอบหลัก |
| `EVIDENCE_REQUIRED` | หลักฐานยังไม่ครบ |
| `DEPENDENCY_INCOMPLETE` / `DEPENDENCY_CYCLE` | กติกางานที่ต้องทำก่อน |
| `STALE_APPROVAL` | ขั้นอนุมัติเปลี่ยนไปแล้ว ให้โหลดหน้าใหม่ |
| `SELF_APPROVAL` / `ALREADY_DECIDED` / `NOT_ELIGIBLE` | ไม่มีสิทธิ์อนุมัติ |
| `COMMENT_REQUIRED` | ส่งกลับต้องมีความเห็น |
| `PLAN_HAS_OPEN_PROJECTS` / `PROJECT_HAS_OPEN_TASKS` | ปิดไม่ได้เพราะยังมีรายการค้าง |
| `ROLE_IN_WORKFLOW` | ลบบทบาทที่ขั้นตอนอนุมัติอ้างอยู่ไม่ได้ |

## หน้า (UI)

| Path | Permission |
|---|---|
| `/work/dashboard` | `work.tasks.read` |
| `/work/tasks`, `/work/tasks/[id]` | `work.tasks.read` |
| `/work/tasks/new` | `work.tasks.create` |
| `/work/plans`, `/work/plans/[id]` | `work.plans.read` |
| `/work/plans/new` | `work.plans.manage` |
| `/work/projects`, `/work/projects/[id]` | `work.projects.read` |
| `/work/projects/new` | `work.projects.manage` |
| `/work/approval-workflows`, `…/new`, `…/[id]` | `work.workflows.manage` |

## สิทธิ์ตามบทบาทเริ่มต้น

| บทบาท | อ่าน | สร้าง/แก้/มอบหมาย | ปฏิบัติงาน | อนุมัติ | แผน/โครงการ | workflow |
|---|---|---|---|---|---|---|
| SUPER_ADMIN | ✓ | ✓ | ✓ | ✓ | จัดการ | จัดการ |
| DIRECTOR, DEPUTY_DIRECTOR, DEPARTMENT_HEAD | ✓ | ✓ | ✓ | ✓ | จัดการ | – |
| TEAM_LEADER | ✓ | ✓ | ✓ | ✓ | อ่าน | – |
| STAFF | ✓ | – | ✓ (+ ความคิดเห็น) | – | อ่าน | – |
| AUDITOR | ✓ | – | – | – | อ่าน | – |
| SERVICE_USER | – | – | – | – | – | – |

ขอบเขตจริงขึ้นกับ data scope ของการมอบบทบาท

> seed เพิ่ม permission ใหม่ให้บทบาทระบบในฐานข้อมูลเดิมโดยไม่ลบของที่มีอยู่
