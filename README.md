# SRU-CCMS — ระบบบริหารจัดการศูนย์คอมพิวเตอร์

**Suratthani Rajabhat University — Computer Center Management System**

ระบบบริหารจัดการงานและภารกิจของศูนย์คอมพิวเตอร์ มหาวิทยาลัยราชภัฏสุราษฎร์ธานี
ออกแบบเป็น Modular Monolith ด้วย Next.js App Router, PostgreSQL และ Ant Design
รองรับภาษาไทย ปีงบประมาณ พ.ศ. (1 ตุลาคม – 30 กันยายน) และโซนเวลา Asia/Bangkok

> **สถานะ: Phase 1–8 เสร็จสิ้น (Phase 8 รอตรวจรับ; Phase 9 ยังไม่เริ่ม)**
> ก่อนเปิดใช้งาน production ยังต้องทดสอบ Google OAuth บน staging, deploy บน Coolify
> และปิดข้อควรพิจารณาด้านความปลอดภัย — ดู [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md)

## ความสามารถหลัก (Phase 1–8)

- การแจ้งเตือนในระบบและทางอีเมล งานพื้นหลัง (BullMQ) และการเตือนตามกำหนด
- Integration API `/api/v1` ด้วย token ที่จำกัด scope
- ปฏิทินกลาง ตารางเวร บำรุงรักษาเชิงป้องกัน KPI แดชบอร์ดผู้บริหาร และรายงาน Excel/PDF
- งบประมาณ: แผนตามแหล่งเงิน จัดสรร โอน เบิกจ่าย ตรวจยอดคงเหลือ และสรุปรายปี
- การวางแผนและผลโครงการ
- ภาระงานบุคลากร: เกณฑ์ตั้งค่าได้ รอบประเมิน หลักฐาน การตรวจรับ และรายงานรายรอบ/รายบุคคล
- Helpdesk พร้อม SLA, มอบหมาย, escalation, การยืนยันจากผู้แจ้ง และความพึงพอใจ
- ทะเบียนทรัพย์สินไอที: การโอน ประวัติสถานะ งานซ่อมบำรุง และรายงาน
- ห้องปฏิบัติการ: เครื่องในห้อง การตรวจห้อง และบันทึกการใช้
- โครงสร้างพื้นฐาน: ทะเบียนระบบ เครือข่าย/IP เหตุขัดข้อง และบำรุงรักษา
- แผนงาน โครงการ งานและภารกิจ: มอบหมายหลายคน, งานที่ต้องทำก่อน, รายงานความคืบหน้า,
  ความคิดเห็น, ไฟล์หลักฐาน (S3 หรือ disk), ขั้นตอนอนุมัติตั้งค่าได้, ไทม์ไลน์ และแดชบอร์ดงาน

- Application shell ภาษาไทย + Ant Design 6 + ฟอนต์ Anuphan (self-host)
- แดชบอร์ดและหน้าสถานะระบบ (PostgreSQL + Redis)
- เข้าสู่ระบบด้วย **ชื่อผู้ใช้/อีเมล + รหัสผ่าน** หรือ **Google Workspace**
- RBAC 8 บทบาท + permission 91 รายการ + data scope
- โครงสร้างหน่วยงานแบบลำดับชั้น ตำแหน่ง ทีมงาน และทะเบียนบุคลากร พร้อมประวัติ
- ปีงบประมาณไทยและข้อมูลหลักกลาง
- จัดการผู้ใช้/บทบาท/สิทธิ์, เปิด-ปิดบัญชี, ปลดล็อก, บังคับออกจากระบบ
- Audit log และประวัติการเข้าสู่ระบบ (ค้นหา/กรองได้)
- Account lockout, rate limiting, password reset/change, session revocation
- Security headers + nonce-based CSP (production)

## เทคโนโลยี

| ชั้น | เทคโนโลยี |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript 5.9 (strict), Ant Design 6, CSS Modules |
| Backend | Next.js Server Components, Route Handlers, Zod |
| Database | PostgreSQL 18, Prisma ORM 7, Prisma Migrate, UUID v7 |
| Cache/Queue | Redis 8 (ioredis), BullMQ; อีเมลผ่าน SMTP (nodemailer) |
| Auth | Auth.js v5 (next-auth 5), Google OAuth + Credentials, Argon2id, RBAC, JWT session |
| Infra | Docker, Docker Compose, Coolify |
| Quality | ESLint 9, Prettier, Vitest, React Testing Library, Playwright, axe, k6 |

## เริ่มต้นใช้งาน (Local)

### สิ่งที่ต้องมี

- Node.js **24+** (พัฒนา/ทดสอบบน Node 26 ได้)
- pnpm **10.28**
- PostgreSQL 18 (หรือใช้ Docker Compose)
- Redis 8 (หรือใช้ Docker Compose)

### ขั้นตอน

```bash
pnpm install

# คัดลอกและปรับค่า environment
cp .env.example .env
# จำเป็น: ตั้ง AUTH_SECRET (อย่างน้อย 32 ตัวอักษร)
#   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# สร้างฐานข้อมูล (กรณีใช้ PostgreSQL ในเครื่อง)
psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE sru_ccms_dev"

# สร้าง Prisma Client + migration + seed (permissions/roles/admin/ขั้นตอนอนุมัติ/SLA ตัวอย่าง)
pnpm prisma generate
pnpm db:migrate
pnpm db:seed

# รัน development server
pnpm dev
```

เปิด http://localhost:3000 (จะ redirect ไป `/login`)

### บัญชีผู้ดูแลเริ่มต้น (development)

Seed สร้างผู้ดูแลจาก `SEED_ADMIN_*` ใน `.env`:

| ค่า | วิธีตั้งค่า |
|---|---|
| ชื่อผู้ใช้ | `SEED_ADMIN_USERNAME` (เช่น `admin`) |
| รหัสผ่าน | `SEED_ADMIN_PASSWORD` — ต้องตั้งเองใน `.env` (เช่น `Admin@12345`) |
| อีเมล | `SEED_ADMIN_EMAIL` (เช่น `admin@sru.ac.th`) |

> ฐานข้อมูลต้องรองรับ extension `btree_gist` (มากับ PostgreSQL; ผู้ใช้เจ้าของฐานข้อมูลสร้างได้)
>
> ถ้าไม่ตั้ง `SEED_ADMIN_PASSWORD` seed จะข้ามการสร้างผู้ดูแล (และจะ error ใน production)
> บัญชีนี้ถูกตั้ง `must_change_password = true` ระบบจะบังคับเปลี่ยนรหัสผ่าน
> เมื่อเข้าสู่ระบบครั้งแรก — **ห้ามใช้รหัสผ่านนี้ใน production**

### Google OAuth (ถ้าต้องการ)

1. สร้าง OAuth Client ที่ Google Cloud Console
2. ตั้ง Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
3. ใส่ `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` ใน `.env`
4. กำหนด `ALLOWED_EMAIL_DOMAINS` (และ `ALLOWED_EMAILS`/`DENIED_EMAILS` ถ้าต้องการ)
5. ค่าเริ่มต้น **ไม่** สร้างบัญชีอัตโนมัติ; ต้องสร้างผู้ใช้ก่อนหรือตั้ง
   `AUTH_GOOGLE_AUTO_PROVISION=true` ตามนโยบาย

ตรวจสอบสถานะระบบได้ที่ http://localhost:3000/api/health

### ตั้งค่าก่อนใช้บริการไอที (Phase 5)

1. `/assets/settings` — หมวดหมู่และสถานที่ทรัพย์สิน (ห้องปฏิบัติการต้องเลือกจากสถานที่)
2. `/helpdesk/settings` — หมวดหมู่เรื่องแจ้งพร้อมหน่วยงานผู้รับ (ถ้าไม่มีจะแจ้งเรื่องไม่ได้)
   และยืนยันค่า SLA ที่ seed ซึ่งเป็นค่าตัวอย่าง
3. กำหนดขอบเขตข้อมูลของบทบาทให้เหมาะสม โดยเฉพาะ `STAFF` (ค่าตั้งต้นในหน้าจอคือ `ALL`)

### ตั้งค่าก่อนใช้งบประมาณและภาระงาน (Phase 6)

1. `/budget/categories` — ตรวจหมวดรายจ่ายที่ seed (5 หมวดมาตรฐาน)
2. `/workload/settings` — สร้างด้าน กลุ่ม และรายการภาระงานตามเกณฑ์ของมหาวิทยาลัย
   (ระบบไม่ seed ให้) แล้วสร้างรอบประเมินและเปลี่ยนเป็น "เปิดรับบันทึก"
3. บุคลากรต้องเชื่อมบัญชีกับข้อมูลบุคลากรและมีสังกัด จึงจะบันทึกภาระงานได้
4. กำหนดขอบเขตของ `workload.records.verify` ผ่านบทบาทหัวหน้าให้ตรงสายบังคับบัญชา

### Worker และอีเมล (Phase 8)

เปิดอีก terminal ข้าง `pnpm dev`:

```bash
pnpm worker
```

ถ้าไม่ตั้ง `SMTP_HOST` การแจ้งเตือนในระบบยังทำงาน แต่ไม่ส่งอีเมล สำหรับทดสอบในเครื่อง
ใช้ Mailpit จาก compose (`docker compose -f docker/docker-compose.yml up -d mailpit`
แล้วตั้ง `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`; กล่องจดหมายที่ http://localhost:8025)
เว็บและ worker ต้องใช้ `AUTH_SECRET`, `APP_URL` และ `SMTP_*` ชุดเดียวกัน
สถานะ worker ดูที่ `/system/settings`

### ทางเลือก: Docker Compose

```bash
docker compose -f docker/docker-compose.yml up -d --build
docker compose -f docker/docker-compose.yml run --rm migrate
```

รายละเอียดเพิ่มเติม: [docker/README.md](docker/README.md)

## Scripts

| คำสั่ง | คำอธิบาย |
|---|---|
| `pnpm dev` | รัน development server |
| `pnpm build` | สร้าง production build (standalone) |
| `pnpm start` | รัน production server |
| `pnpm typecheck` | ตรวจ TypeScript |
| `pnpm lint` / `pnpm lint:fix` | ตรวจ/แก้ไข ESLint |
| `pnpm format` / `pnpm format:check` | จัดรูปแบบด้วย Prettier |
| `pnpm test` / `pnpm test:watch` | รัน Vitest (unit + integration) |
| `pnpm test:e2e` | Playwright + axe บน production build (`pnpm build` ก่อน) |
| `pnpm test:performance` | load test ด้วย k6 บนข้อมูลปริมาณมาก (`pnpm build` ก่อน) |
| `pnpm worker` / `pnpm worker:health` | รัน worker / ตรวจว่า worker ทำงาน |
| `pnpm prisma generate` | สร้าง Prisma Client |
| `pnpm db:migrate` | สร้าง migration ใหม่ (dev) |
| `pnpm db:deploy` | apply migration (production/CI) |
| `pnpm db:status` | ตรวจสถานะ migration |
| `pnpm db:seed` | seed ข้อมูลตั้งต้น |
| `pnpm db:reset` | reset ฐานข้อมูล (dev เท่านั้น) |
| `pnpm docker:config` | ตรวจสอบ compose file |
| `pnpm docker:up` / `pnpm docker:down` | จัดการ stack สำหรับพัฒนา |

## การทดสอบ

Vitest รันทั้ง unit tests และ integration tests:

- Unit tests: pure logic (permissions, password policy, Google policy, schemas ฯลฯ)
- Integration tests: ใช้ PostgreSQL และ Redis จริง
  - Global setup จะสร้างฐานข้อมูล `sru_ccms_test` และ apply migration ให้อัตโนมัติ
  - ใช้ Redis database index 15 (`REDIS_URL` ใน test) เพื่อไม่ปะปนข้อมูลพัฒนา
  - ต้องมี PostgreSQL/Redis รันอยู่ และผู้ใช้ DB มีสิทธิ์สร้าง database

```bash
pnpm test
```

ห้ามรันชุดเทสต์สองชุดพร้อมกันบนฐานเดียวกัน เพราะ global setup สร้าง schema ใหม่
หากต้องรันขนาน ให้กำหนด `TEST_DATABASE_URL` และ `TEST_REDIS_URL` แยกกัน

> Integration tests ตั้งค่า environment เองใน `vitest.setup.ts`
> (`DATABASE_URL` → `sru_ccms_test`, `REDIS_URL` → `/15`) ไม่แตะข้อมูล development

### E2E และ load test

ทั้งสองสร้างฐานข้อมูล scratch ใหม่ทุกครั้ง และยอมรับเฉพาะชื่อที่ลงท้าย `_e2e` / `_perf`

- E2E: ใช้ Chrome ที่ติดตั้งในเครื่อง (หรือ `E2E_CHANNEL=chromium` หลัง
  `pnpm exec playwright install chromium`) เปิด standalone server, worker และ SMTP ทดสอบเอง
- Load test: ต้องติดตั้ง [k6](https://k6.io)

## โครงสร้างโปรเจกต์

```
src/
  app/                 # Next.js App Router (auth/, dashboard/, api/)
  components/          # UI ที่ reuse ได้ (layout, common)
  config/              # app config, theme tokens, navigation
  lib/                 # db, redis, logger, auth, validation, datetime, security, storage
  modules/
    identity/          # Phase 2: auth, users, roles, permissions, audit
    organization/      # Phase 3: departments, positions, teams, personnel
    system/            # Phase 3: fiscal years, master data
    work-management/   # Phase 4: plans, projects, tasks, approvals, attachments
    helpdesk/          # Phase 5: tickets, SLA
    asset-management/  # Phase 5: assets, transfers, maintenance
    laboratory/        # Phase 5: rooms, devices, inspections, usage
    infrastructure/    # Phase 5: systems, IPAM, incidents
    service-shared/    # Phase 5: numbering, audit, form helpers
    project-budget/    # Phase 6: project planning, budget ledger
    personnel-workload/ # Phase 6: criteria, records, verification, reports
    calendar/ kpi/ reporting/ dashboard/ # Phase 7
    notification/      # Phase 8: notifications, email outbox, reminders
    integration/       # Phase 8: API tokens and /api/v1
  worker/              # Phase 8: background process
  services/            # business services (health, settings)
  generated/prisma/    # Prisma Client (generated — ไม่ commit)
prisma/                # schema, migrations, seed
tests/                 # unit / integration / e2e / performance
docker/                # Dockerfile, docker-compose
docs/                  # architecture, database, deployment, security
```

## เอกสาร

- [ARCHITECTURE.md](ARCHITECTURE.md) — สถาปัตยกรรมและหลักการออกแบบ
- [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) — ความคืบหน้าและผลการตรวจสอบ
- [CHANGELOG.md](CHANGELOG.md) — ประวัติการเปลี่ยนแปลง
- [docs/architecture/overview.md](docs/architecture/overview.md)
- [docs/architecture/module-boundaries.md](docs/architecture/module-boundaries.md)
- [docs/database/erd.md](docs/database/erd.md)
- [docs/database/migration-strategy.md](docs/database/migration-strategy.md)
- [docs/api/phase2-auth-admin.md](docs/api/phase2-auth-admin.md) — API/Server Actions/สิทธิ์ Phase 2
- [docs/api/phase3-organization.md](docs/api/phase3-organization.md) — Server Actions/สิทธิ์/กติกา Phase 3
- [docs/api/phase4-work-management.md](docs/api/phase4-work-management.md) — Route Handlers/Server Actions/สิทธิ์ Phase 4
- [docs/api/phase5-it-service.md](docs/api/phase5-it-service.md) — Route Handlers/Server Actions/สิทธิ์ Phase 5
- [docs/api/phase6-budget-workload.md](docs/api/phase6-budget-workload.md) — Route Handlers/Server Actions/สิทธิ์ Phase 6
- [docs/api/phase7-calendar-kpi-reporting.md](docs/api/phase7-calendar-kpi-reporting.md) — Phase 7
- [docs/api/phase8-integration.md](docs/api/phase8-integration.md) — API v1, การแจ้งเตือน และ worker (Phase 8)
- [docs/deployment/local-development.md](docs/deployment/local-development.md)
- [docs/deployment/coolify.md](docs/deployment/coolify.md)
- [docs/security/security-baseline.md](docs/security/security-baseline.md)

## หมายเหตุด้านความปลอดภัย

- ค่า secret ทั้งหมดอยู่ใน environment ฝั่ง server และไม่ถูกส่งไปยัง client bundle
- CSP เป็น nonce-based ใน production; ยังคง `style-src 'unsafe-inline'` สำหรับ Ant Design
- **ห้ามใช้รหัสผ่าน seed ใน production** และควรตั้ง `AUTH_SECRET` ใหม่ทุก environment
- Google OAuth ควรทดสอบบน staging ก่อนเปิด production
- ระบบใช้ `session_version` เพื่อ revoke session ทั้งหมดของผู้ใช้เมื่อจำเป็น

## License

Internal use — Suratthani Rajabhat University
