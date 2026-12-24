# ARCHITECTURE — SRU-CCMS

เอกสารนี้สรุปสถาปัตยกรรมของระบบ SRU-CCMS ณ สิ้นสุด Phase 5 และทิศทางที่วางไว้สำหรับ Phase ถัดไป

## 1. ภาพรวม

SRU-CCMS เป็น **Modular Monolith** ที่รันอยู่บน Next.js App Router เดียว
แยกความรับผิดชอบเป็น 3 ชั้นหลัก:

```
┌─────────────────────────────────────────────────────────────┐
│ Presentation: src/app, src/components                        │
│  - Server Components, Client Components, Route Handlers      │
│  - ไม่มี business logic; เรียก service เท่านั้น               │
├─────────────────────────────────────────────────────────────┤
│ Application/Domain: src/services, src/modules/*              │
│  - business rules, validation (Zod), authorization            │
│  - orchestration, transactions                                │
├─────────────────────────────────────────────────────────────┤
│ Infrastructure: src/lib/{db,redis,logger,auth,security,...}  │
│  - Prisma Client, Redis, logging, env, object storage, auth   │
└─────────────────────────────────────────────────────────────┘
```

**ทิศทางการพึ่งพา:** Presentation → Service → Infrastructure
ห้าม Infrastructure import Presentation และห้ามข้ามชั้นย้อนกลับ

## 2. หลักการสำคัญ

1. **Server-side authorization** — ทุก Route Handler / Server Action ต้องตรวจสิทธิ์จาก server (Phase 2)
2. **Centralized validation** — Zod schema ใช้ร่วมกันระหว่าง UI form และ server
3. **Centralized error handling** — ใช้ `AppError` + error boundary; ข้อความถึงผู้ใช้ไม่เปิดเผย internals
4. **Audit logging** — mutation สำคัญทั้งหมดจะบันทึก audit log (Phase 2)
5. **Database normalization** — ใช้ FK/unique/index/check constraints; JSONB เฉพาะ configuration/metadata
6. **No business logic in UI** — component ทำหน้าที่แสดงผลและเรียก service
7. **Data scope authorization** — ผูกกับหน่วยงาน/ทีม/เจ้าของข้อมูล (Phase 2)

## 3. Runtime data flow

ตัวอย่างหน้า `/system/health`:

```
Route (Server Component)
  → getHealthReport()  [src/services/health]
      → prisma.$queryRaw`SELECT 1`   [src/lib/db]
      → getRedis().ping()            [src/lib/redis]
  → render Ant Design components
```

- หน้า `/dashboard` และ `/system/health` ใช้ `export const dynamic = "force-dynamic"`
  เพื่อไม่ให้ `next build` ต้องเชื่อมต่อฐานข้อมูล
- Layout อ่านชื่อหน่วยงานจาก `system_settings` ผ่าน service ที่มี fallback
  (ฐานข้อมูลล่มต้องไม่ทำให้ shell ล่ม)

## 4. Authentication & Authorization (Phase 2 — implemented)

- Auth.js (next-auth 5) + **JWT session strategy**
  - **Credentials** (username หรืออีเมล) ด้วย Argon2id
  - **Google OAuth** จำกัดโดเมน (`ALLOWED_EMAIL_DOMAINS`) + allow/deny list,
    ตรวจ `email_verified`, linking เฉพาะอีเมลที่ยืนยันแล้ว
- เก็บผู้ใช้/บัญชี OAuth ในตารางของระบบเอง (`users`, `auth_accounts`)
  (ไม่ใช้ `@auth/prisma-adapter` เพราะ peer dependency รองรับ Prisma ถึง v6 เท่านั้น)
- RBAC + Permission + Data Scope ตรวจที่ server ทุกครั้งผ่าน
  `src/modules/identity/session.ts`; proxy ตรวจ signed JWT claim เพื่อ deny ต้นทาง
- Route protection ใช้ `src/proxy.ts` (Next.js 16 เปลี่ยนชื่อจาก `middleware.ts`)
- Session revocation ใช้ `users.session_version`; cookie `HttpOnly`/`SameSite=Lax`/`Secure`
- การซ่อนเมนู/ปุ่มเป็นเพียง UX ไม่ใช่กลไกควบคุมสิทธิ์
- Audit log + login history บันทึกทุกเหตุการณ์สำคัญ

### Flow สรุป

```
Login (Credentials/Google)
  → Auth.js authorize / signIn callback
      → authenticateCredentials / resolveGoogleLogin
          → rate limit (Redis) + lockout (DB) + Argon2id verify
          → login_history + audit_logs
  → JWT (user id + sessionVersion + roles/permissions snapshot)
  → ทุก request:
      proxy ตรวจ token → page/action/route guard
          → getSessionAccess() อ่าน DB ซ้ำ (roles/perms/status/sessionVersion)
          → requirePermission()
```

### Organization data scope (Phase 3)

กติกาอยู่ที่ `src/modules/organization/scope.ts` และตรวจใน service ทุกครั้ง
การอ่านกับการเขียนใช้กติกาคนละชุด — ดู
[ADR-0005](docs/architecture/adr/0005-organization-scope-and-history.md)

### Work management (Phase 4)

`src/modules/work-management/` — กติกาใน [ADR-0006](docs/architecture/adr/0006-work-management.md)

```
page / Server Action / Route Handler
  → workRequest / requireWorkPage   (permission + loadWorkContext จาก DB)
  → *-service.ts
      → withLockedTask()            (SELECT … FOR UPDATE + ตรวจการมองเห็น)
          → กติกาใน access.ts, task-lifecycle.ts (pure)
          → changeStatus()          (ตรวจ transition + history + audit)
```

- ไฟล์แนบผ่าน interface `ObjectStorage` (`src/lib/storage`): driver `s3` และ `local`
- ฟอร์มที่กรอกหลายช่องใช้ `components/common/ActionForm` เพราะ React ล้างค่าใน
  `<form action>` ทุกครั้งแม้ action คืน error
- เพดานอัปโหลดต้องต่ำกว่า `experimental.proxyClientMaxBodySize` (มีเทสต์บังคับ)
  เพราะ proxy ตัด body ส่วนเกินโดยไม่คืน error

### IT service และทรัพย์สิน (Phase 5)

โมดูล `helpdesk`, `asset-management`, `laboratory`, `infrastructure` และ
`service-shared` — กติกาใน [ADR-0007](docs/architecture/adr/0007-it-service-asset-management.md)

- ใช้ `WorkContext` และกติกา scope ของ Phase 4 ซ้ำ (คิดจากบทบาทที่ให้ permission นั้น)
- แต่ละโมดูลมี `access.ts` (การมองเห็น), กติกา pure และ service ที่ล็อกแถวก่อนตรวจเงื่อนไข
- หน่วยงาน/สถานที่/ผู้ถือครองของทรัพย์สินมีผู้เขียนจุดเดียว:
  `asset-management/custody.ts` ซึ่งสร้างประวัติการโอนเสมอ
- ตัวกรอง Prisma: `{}` ภายใน `OR` ถูกตัดทิ้ง กรณี "ไม่จำกัด" ต้องจัดการก่อนประกอบ `OR`

### งบประมาณและภาระงาน (Phase 6)

โมดูล `project-budget` และ `personnel-workload` — กติกาใน
[ADR-0008](docs/architecture/adr/0008-project-budget-workload.md)

- ใช้ตาราง `projects` ของ Phase 4 ต่อยอดด้วยเป้าหมาย ผลโครงการ และรายการงบ
- เงินทุกการเคลื่อนไหวเป็นแถวใน `budget_transactions`; ยอดของรายการเปลี่ยนโดย trigger เท่านั้น
  mutation ทุกตัวล็อกแถวแผนผ่าน `lockBudgetPlan`
- บันทึกภาระงานคัดลอกเกณฑ์และสังกัด ณ วันปฏิบัติ การแก้เกณฑ์หรือย้ายหน่วยงานภายหลัง
  ไม่เปลี่ยนผลที่ส่งแล้ว; mutation ใช้ `withLockedRecord`
- รายงานคำนวณจากบันทึกที่ผู้ดูมีสิทธิ์เห็น และนับผลเฉพาะ `VERIFIED`

### กติกาของ Server Component

- ห้ามใช้ `<Typography.Text>` หรือ compound component อื่นของ Ant Design ใน Server Component
  ให้ import จาก `@/components/common/antd` (มี guard test บังคับ)
- ห้ามส่ง function ที่ไม่ใช่ Server Action จาก Server Component ไป Client Component
- ปุ่ม submit ต้องระบุ `htmlType="submit"`; ปุ่มยืนยันให้ใช้
  `@/components/common/ConfirmActionForm`
- ทุกหน้า render ต่อ request เพราะ CSP ใช้ nonce

## 5. Database conventions

| หัวข้อ | ข้อกำหนด |
|---|---|
| Primary key | `UUID` แบบ `uuid(7)` (time-ordered), `@db.Uuid` |
| Timestamps | `TIMESTAMPTZ(3)` ทุกฟิลด์ (`@db.Timestamptz(3)`) เก็บ UTC |
| ชื่อตาราง/คอลัมน์ | snake_case ผ่าน `@@map` / `@map` |
| เงิน | `NUMERIC(14,2)` |
| JSON | JSONB เฉพาะ configuration/event metadata |
| Migration | Prisma Migrate, forward-only, ห้าม `db push` ใน production |
| Timezone | แปลงเป็น Asia/Bangkok ที่ชั้นแสดงผลเท่านั้น |

ดูรายละเอียด: [docs/database/erd.md](docs/database/erd.md),
[docs/database/migration-strategy.md](docs/database/migration-strategy.md)

## 6. Validation & error handling

- `src/lib/validation/env.ts` ตรวจ environment ตอนเริ่มระบบ (fail fast, ไม่พิมพ์ secret)
- `src/lib/errors/app-error.ts` — error ที่มี code/httpStatus/isOperational
- Route Handler คืน JSON ที่ไม่เปิดเผย stack trace หรือ connection string
- Client error boundary: `src/app/error.tsx`, `src/app/global-error.tsx`

## 7. Logging & observability

- `pino` แบบ structured JSON + redaction (`password`, `token`, `authorization`, `cookie`, `secret`)
- Audit log (`audit_logs`) สำหรับ mutation สำคัญ และ login history (`login_history`)
- Health endpoint: `GET /api/health` คืน 200 เมื่อทุก dependency พร้อม, 503 เมื่อ degraded
- Phase 8: worker เขียน log โครงสร้างเดียวกัน; `src/instrumentation.ts` บันทึก error ที่ไม่มีผู้จัดการ;
  Auth.js ใช้ logger กลาง · metrics, tracing และ alerting ยังไม่มี (Phase 9)

### Background work และ integration (Phase 8, ADR-0010)

- การแจ้งเตือนเขียนใน transaction ของการเปลี่ยนแปลง อีเมลเป็น outbox ใน PostgreSQL
- `src/worker/` เป็น process แยก ใช้ service ชุดเดียวกับเว็บ ผ่าน BullMQ บน Redis
- `src/app/api/v1/` ยืนยันตัวด้วย bearer token ผ่านตัวครอบเดียว `handleApi`

## 8. Time & fiscal year

- เก็บเวลาเป็น UTC (timestamptz)
- Prisma client ต้องสร้างผ่าน `src/lib/db/adapter.ts` เท่านั้น ซึ่งตั้ง session เป็น UTC
  (adapter ของ Prisma สมมติเช่นนั้น มิฉะนั้นเวลาจะถูกเก็บคลาดตาม timezone ของ server)
- แปลง/แสดงผลผ่าน `src/lib/datetime/format.ts` (`th-TH-u-ca-buddhist`, Asia/Bangkok)
- ปีงบประมาณ: 1 ต.ค. – 30 ก.ย. ตั้งชื่อตามปี พ.ศ. ที่สิ้นสุด
  (`src/lib/datetime/fiscal-year.ts`)

## 9. UI & theming

- Ant Design 6 + `@ant-design/nextjs-registry` (SSR style extraction)
- Design tokens กลางที่ `src/config/theme.ts` (ใช้ธีม default ของ Ant Design กำหนดทับเฉพาะฟอนต์ Anuphan)
- ฟอนต์ self-host ผ่าน `@fontsource/anuphan` (ไม่พึ่ง Google Fonts ตอน build)
- Component กลางที่ `src/components/common`: ฟอร์ม (`ActionForm`, `fields`), ฟอร์มใน Drawer/Modal
  (`ActionPanel`), การดำเนินการของระเบียน (`RecordActions`), ตาราง (`RecordTable`, `DataTable`),
  ประวัติ (`RecordList`) และตัวเลขสรุป (`StatBar`) — กติกาการใช้อยู่ใน ADR-0012
- ช่องวันที่แสดงและรับปี พ.ศ. (`ThaiDatePicker`) ค่าที่ส่งไป server ยังเป็น ISO
- Navigation config กลาง (`src/config/navigation.tsx`) แสดงโมดูลที่ยังไม่เปิดใช้งานเป็น disabled พร้อม Phase

## 10. Security headers & CSP (Phase 2)

`next.config.ts` ตั้งค่า security headers ทุก route:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy`
- `Cross-Origin-Opener-Policy` / `Cross-Origin-Resource-Policy`
- `Strict-Transport-Security` (production)
- ปิด `poweredByHeader`

`src/proxy.ts` สร้าง **Content-Security-Policy ต่อ request**:

- production: `script-src 'self' 'nonce-<random>' 'strict-dynamic'`
- development: ผ่อนปรนเพื่อให้ Turbopack HMR ทำงาน
- ยังคง `style-src 'unsafe-inline'` สำหรับ Ant Design CSS-in-JS
  (ยังเปิดไว้ ดู Known gaps ใน security baseline)
- `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`

## 11. Deployment topology (เป้าหมาย)

```
Coolify
 ├── app (Next.js standalone, healthcheck /api/health)
 ├── worker (BullMQ, Docker target `worker`)
 ├── postgres (persistent volume + backup)
 ├── redis (persistent volume)
 └── S3-compatible object storage (ใช้ตั้งแต่ Phase 4)
```

Migration ใช้ one-shot job (`prisma migrate deploy`) ก่อนเปิด app instance ใหม่
รายละเอียด: [docs/deployment/coolify.md](docs/deployment/coolify.md)

## 12. Phase roadmap

| Phase | ขอบเขต | สถานะ |
|---|---|---|
| 1 | Foundation, shell, DB/Redis, health, Docker, docs | ✅ เสร็จ |
| 2 | Auth.js, RBAC/permissions, user admin, audit/login logs | ✅ เสร็จ |
| 3 | Organization, personnel, fiscal year, master data | ✅ เสร็จ |
| 4 | Work plans, projects, tasks, approvals, attachments | ✅ เสร็จ |
| 5 | Helpdesk, assets, laboratories, infrastructure | ✅ เสร็จ |
| 6 | Projects/budget, workload | ✅ เสร็จ (รอตรวจรับ) |
| 7 | Calendar, KPI, reporting, Excel/PDF | ✅ เสร็จ (นโยบายรอยืนยัน) |
| 8 | Notifications, BullMQ, tests, security/performance, a11y | ✅ เสร็จ (รอตรวจรับ) |
| 9 | Production deployment on Coolify, backup/restore, monitoring | ⏸ |

## 13. Architectural decisions

- [ADR-0001 — Stack & versions](docs/architecture/adr/0001-stack-and-versions.md)
- [ADR-0002 — Prisma 7 ESM + driver adapter](docs/architecture/adr/0002-prisma-7-esm-adapter.md)
- [ADR-0003 — Auth strategy (Phase 2)](docs/architecture/adr/0003-auth-strategy-phase2.md)
- [ADR-0004 — Ant Design SSR & theme](docs/architecture/adr/0004-antd-ssr-theme.md)
- [ADR-0005 — Organization scope & history](docs/architecture/adr/0005-organization-scope-and-history.md)
- [ADR-0006 — Work management](docs/architecture/adr/0006-work-management.md)
- [ADR-0007 — IT service & asset management](docs/architecture/adr/0007-it-service-asset-management.md)
- [ADR-0008 — Project, budget & workload](docs/architecture/adr/0008-project-budget-workload.md)
- [ADR-0009 — Calendar, KPI & reporting](docs/architecture/adr/0009-calendar-kpi-reporting.md)
- [ADR-0010 — Integration & quality assurance](docs/architecture/adr/0010-integration-quality.md)
- [ADR-0011 — Production deployment](docs/architecture/adr/0011-production-deployment.md)
- [ADR-0012 — Ant Design redesign](docs/architecture/adr/0012-antd-redesign.md)
