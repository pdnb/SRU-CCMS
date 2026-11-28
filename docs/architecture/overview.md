# ภาพรวมสถาปัตยกรรม (Architecture Overview)

## Context

ศูนย์คอมพิวเตอร์ มหาวิทยาลัยราชภัฏสุราษฎร์ธานี ต้องการระบบเดียวสำหรับบริหารงาน
12 ด้าน ตั้งแต่แผนงาน/ภารกิจ, Helpdesk, ทรัพย์สิน, ห้องปฏิบัติการ, โครงสร้างพื้นฐาน,
งบประมาณ, ภาระงาน, ปฏิทิน, KPI จนถึงงานรายงานและผู้ดูแลระบบ

ข้อจำกัดสำคัญ:

- ผู้ใช้หลักเป็นเจ้าหน้าที่มหาวิทยาลัย → ภาษาไทยเป็นค่าเริ่มต้น
- ปีงบประมาณไทย (1 ต.ค. – 30 ก.ย.) และ พ.ศ.
- ต้อง deploy บน Coolify ด้วย Docker
- ข้อมูลบางส่วนอ่อนไหว (บุคลากร, งบประมาณ, หลักฐานผลงาน) → ต้องมี RBAC + audit log

## Module map

| รหัส | โมดูล | Phase |
|---|---|---|
| M01 | Dashboard (Executive/Department/Team/Personal) | 1 (shell), 7 (ข้อมูลจริง) |
| M02 | Organization Management | 3 |
| M03 | Work Management | 4 |
| M04 | IT Helpdesk | 5 |
| M05 | IT Asset Management | 5 |
| M06 | Computer Laboratory Management | 5 |
| M07 | Infrastructure Management | 5 |
| M08 | Project & Budget Management | 6 |
| M09 | Personnel Workload | 6 |
| M10 | Calendar & Maintenance | 7 |
| M11 | KPI & Reporting | 7 |
| M12 | System Administration | 2–3 |
| — | Identity & Access | 2 |

## Logical layers

| Layer | ตำแหน่ง | หน้าที่ |
|---|---|---|
| Presentation | `src/app`, `src/components` | Routing, rendering, form state, เรียก service |
| Application/Domain | `src/services`, `src/modules/*` | Business rules, validation, authorization, transactions |
| Infrastructure | `src/lib/*` | Prisma, Redis, logging, storage, security utilities |

## Cross-cutting concerns

- **Validation:** Zod schema กลาง ใช้ทั้ง client/server
- **Errors:** `AppError` + error boundary + safe messages
- **Auth:** Auth.js v5 (Credentials + Google), JWT session + revocation,
  RBAC + permission + data scope (implemented Phase 2)
- **Audit:** audit log + login history ทุก mutation/การเข้าสู่ระบบที่สำคัญ (Phase 2)
- **Time:** UTC ใน DB, Asia/Bangkok/BE ที่ UI
- **Observability:** structured logs, `/api/health`

## Deployment view

```
Browser ──HTTPS──> Coolify proxy ──> Next.js standalone (app)
                                          │
                                          ├── PostgreSQL (persistent volume)
                                          ├── Redis (persistent volume)
                                          └── S3-compatible storage (Phase 8)
```

- Container image ใช้ multi-stage build และรันด้วย non-root
- Health check: `GET /api/health`
- Migration: one-shot job (`prisma migrate deploy`) ก่อน rollout

## Non-functional targets

| หัวข้อ | เป้าหมาย |
|---|---|
| Accessibility | WCAG AA, คีย์บอร์ดใช้งานได้, contrast เพียงพอ |
| Performance | pagination/filter ที่ server, หลีกเลี่ยง N+1 |
| Security | OWASP baseline, server-side authz, audit log |
| Reliability | health checks, graceful degradation เมื่อ Redis ล่ม |
| Maintainability | module boundaries, strict TS, tests, docs |
