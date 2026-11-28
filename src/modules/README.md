# โมดูลธุรกิจ (Domain Modules)

โฟลเดอร์นี้จะเก็บโมดูลธุรกิจตาม Modular Monolith Architecture:

| รหัส | โมดูล | Phase |
|---|---|---|
| M01 | dashboard | 1 (shell) / 7 (ข้อมูลจริง) |
| M02 | organization | 3 |
| M03 | work-management | 4 |
| M04 | helpdesk | 5 |
| M05 | asset-management | 5 |
| M06 | laboratory | 5 |
| M07 | infrastructure | 5 |
| M08 | project-budget | 6 |
| M09 | personnel-workload | 6 |
| M10 | calendar | 7 |
| M11 | kpi | 7 |
| M12 | system | 2–3 |
| — | identity | 2 |
| — | reporting | 7 |

## สถานะการ implement

- **identity (Phase 2 — เสร็จแล้ว)** อยู่ที่ `src/modules/identity/`:
  - `permissions.ts`, `roles.ts` — permission catalog + role definitions (pure, testable)
  - `password.ts`, `auth-policy.ts`, `google-policy.ts` — password/authentication policy
  - `auth-service.ts` — credentials login, lockout, Google linking/provisioning
  - `session.ts` — server-side guards (`requireAuth` / `requirePermission`)
  - `user-service.ts`, `role-service.ts` — user/role administration + audit
  - `reset-password-service.ts` — reset token / change password
  - `audit-service.ts` — audit log + login history
  - `schemas.ts` — Zod schemas ใช้ร่วมกันทั้ง action/API/UI
  - `actions/` — Server Actions (auth, user, role)
  - `components/` — ฟอร์ม/ตารางของโมดูล (client components)
- **organization (Phase 3 — เสร็จแล้ว)** อยู่ที่ `src/modules/organization/`:
  หน่วยงาน ตำแหน่ง ทีม บุคลากร, `scope.ts`/`scope-service.ts` (data scope),
  `periods.ts` (กติกาช่วงวันที่ของประวัติ), `hierarchy.ts`
- **system (บางส่วน — Phase 3)** อยู่ที่ `src/modules/system/`: ปีงบประมาณและข้อมูลหลักกลาง
- **work-management (Phase 4 — เสร็จแล้ว)** อยู่ที่ `src/modules/work-management/`:
  - pure: `access.ts` (สิทธิ์และขอบเขต), `task-lifecycle.ts`, `planning-rules.ts`, `timeline.ts`
  - service: แผน โครงการ งาน การปฏิบัติงาน การอนุมัติ ความคิดเห็น ไฟล์แนบ workflow แดชบอร์ด
  - `task-transaction.ts` — mutation ของงานทุกตัวต้องผ่าน `withLockedTask`
  - `actions/`, `components/`
- **helpdesk, asset-management, laboratory, infrastructure (Phase 5 — เสร็จแล้ว)**
  และ `service-shared` (เลขที่เอกสาร, audit, ตรวจสิทธิ์ตามหน่วยงาน, schema และ helper ร่วม)
  — ใช้กติกา scope จาก `work-management/access.ts`
- **project-budget, personnel-workload (Phase 6 — เสร็จแล้ว)** — งบประมาณใช้ `lockBudgetPlan`,
  บันทึกภาระงานใช้ `withLockedRecord` สำหรับ mutation ทุกตัว
- โมดูลที่เหลือยังไม่เริ่มตาม Phase

## กติกาขอบเขต

1. UI (`src/app`, `src/components`) เรียกใช้ service ของโมดูลเท่านั้น ห้ามเขียน business logic ใน component
2. โมดูลหนึ่งห้าม import โค้ดภายในของอีกโมดูลโดยตรง ให้สื่อสารผ่าน service/interface ที่ประกาศไว้
3. ทุกการอ่าน/เขียนข้อมูลต้องผ่าน Prisma client กลาง (`src/lib/db`) และตรวจสิทธิ์ฝั่ง server
4. Validation ใช้ Zod schema ที่ประกาศในโมดูลนั้น และ reuse ได้ทั้ง Server Action/Route Handler
5. ทุก mutation สำคัญต้องบันทึก audit log (เริ่ม Phase 2)
