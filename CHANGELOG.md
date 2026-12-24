# Changelog

รูปแบบอ้างอิง [Keep a Changelog](https://keepachangelog.com/th/1.1.0/)
และใช้ [Semantic Versioning](https://semver.org/)

## [Unreleased]

### Changed — หน้าจอใช้ Ant Design ทั้งระบบ (ADR-0012)

- ฟอร์มย่อยในหน้ารายละเอียดเปิดใน Drawer หรือ Modal แทนการกางในหน้า
  มีปุ่มหลักหนึ่งปุ่มสำหรับขั้นถัดไป ที่เหลืออยู่ในเมนู “ดำเนินการ”
- ตัวเลือกในฟอร์มพิมพ์ค้นหาได้ และช่องวันที่แสดงและรับปี พ.ศ.
- ประวัติเป็นเส้นเวลา ปฏิทินใช้ `Calendar` และตัวเลขสรุปรวมในการ์ดเดียว
- ตารางเรียงจากหัวคอลัมน์ได้ และตัวกรองที่ใช้อยู่แสดงเป็นป้ายที่กดลบได้
- การยืนยันใช้กล่องของระบบแทน `window.confirm`
- ริบบอนใช้ `Tabs` และ `Button` พฤติกรรมเดิม
- Dependency: `@rc-component/picker` ประกาศเป็น direct dependency (รุ่นเดิมที่ `antd` ใช้)

### Fixed

- ข้อความยืนยันหายไปพร้อมฟอร์มที่หมดสิทธิ์ใช้หลังทำสำเร็จ

## [0.8.0] — 2026-11-30

### Added — Phase 8: Integration & Quality Assurance

- การแจ้งเตือนในระบบ 18 ประเภท ศูนย์แจ้งเตือน และการตั้งค่าอีเมลรายบุคคลและระดับองค์กร
- อีเมลแบบ outbox: retry พร้อม backoff, ส่งใหม่ด้วยมือ, กู้งานที่ค้าง
- Worker (BullMQ): ส่งอีเมล เตือนกำหนด ล้างข้อมูลเก่า heartbeat และ Docker target `worker`
- รีเซ็ตรหัสผ่านทางอีเมลเมื่อตั้งค่า SMTP
- Integration API `/api/v1` และหน้าจัดการโทเค็น
- ชุดเทสต์ E2E (Playwright + axe) และ load test (k6)
- Permission เพิ่ม 2 รายการ (รวม 91); Server Action 7 ตัว; หน้าจอใหม่ 4 หน้า
- Dependency: `bullmq`, `nodemailer`; `tsx` ย้ายเป็น runtime dependency ของ worker;
  dev: `@playwright/test`, `@axe-core/playwright`, `smtp-server`

### Fixed

- rate limit ของคำขอแรกหลังเริ่ม server ถูกข้าม (fail-open) ขณะ Redis กำลังเชื่อมต่อ
- สีตัวอักษรหลายจุดมี contrast ต่ำกว่า WCAG AA; แถบความคืบหน้าไม่มีชื่อ;
  ตารางที่เลื่อนแนวนอนใช้คีย์บอร์ดไม่ได้
- แดชบอร์ดแสดงปุ่มสถานะระบบแก่ผู้ไม่มีสิทธิ์
- log: Auth.js พิมพ์ stack trace ทุกครั้งที่รหัสผ่านผิด; log รีเซ็ตรหัสผ่านมีตัวอักษรต้นของบัญชี

### Security

- override `effect` 3.22.1; จำกัดอัตราการอัปโหลด; บันทึก error ที่ไม่มีผู้จัดการโดยตัด query string

### Database

- `20261130010000_phase8_notifications_integration` — 4 ตาราง, 3 enum
- `20261130010100_phase8_notifications_integrity` — check constraint และ trigger

## [0.7.0] — 2026-11-30

### Added — Phase 7: Calendar, KPI & Reporting

- ปฏิทินกลาง กิจกรรม ตารางเวร และแผนบำรุงรักษาเชิงป้องกันตามรอบ
- KPI: หมวด ตัวชี้วัด รอบรายงาน ค่าเป้าหมาย แหล่งข้อมูลอัตโนมัติ 6 แบบ การยืนยันและตรึงผล
- แดชบอร์ดผู้บริหาร และรายงาน 7 ชุดที่กรองตามปีงบประมาณ/หน่วยงาน พร้อม export Excel และ PDF
- Permission เพิ่ม 14 รายการ (รวม 89), Route Handler export 1 ตัว, Server Action 18 ตัว
- Dependency ใหม่: `pdfkit`, `write-excel-file` และฟอนต์ Sarabun (OFL 1.1) ใน `assets/fonts/`

### Security

- รายงานและแดชบอร์ดไม่แสดงระเบียนที่ผู้ดูเปิดในโมดูลต้นทางไม่ได้ (ยกเว้นค่ารวม KPI)
- การดาวน์โหลดต้องมี `reports.export` และลง audit พร้อมตัวกรองและจำนวนแถว
- ข้อความใน xlsx เขียนเป็นชนิดข้อความ (กัน formula injection)

### Database

- `20261128030000_phase7_calendar_kpi` และ `20261128030100_phase7_calendar_kpi_integrity`

## [0.6.0] — 2026-11-28

### Added — Phase 6: Project, Budget & Workload

- การวางแผนโครงการ: วัตถุประสงค์ เป้าหมายพร้อมกำหนดเสร็จ ผลโครงการ และยอดงบของโครงการ
- งบประมาณ: หมวดรายจ่าย, แผนตามปีงบประมาณ/หน่วยงาน/แหล่งเงิน, รายการจัดสรร,
  จัดสรร ลดยอด โอน เบิกจ่าย และยกเลิกการเบิกจ่าย จากสมุดรายการแบบ append-only
  พร้อมหน้าสรุปตามแหล่งเงิน หมวด และโครงการ
- ภาระงาน: ลำดับชั้น ด้าน/กลุ่ม/รายการ, รอบประเมินหลายรอบ, บันทึกของบุคลากร,
  ไฟล์หลักฐาน, การตรวจรับหลายรอบพร้อมประวัติ, รายงานรายบุคคลและภาพรวมตามรอบ
- Permission เพิ่ม 8 รายการ (รวม 75) และหมวดรายจ่ายตั้งต้น 5 หมวด
- Route Handler หลักฐานภาระงาน 2 ตัว, Server Action 26 ตัว, หน้าจอใหม่ 11 หน้า

### Security

- ยอดงบตรวจสองชั้น: service ใต้ row lock และ trigger/check constraint ใน PostgreSQL
- ตรวจรับภาระงานของตนเองไม่ได้; ผลตรวจและหลักฐานที่ส่งแล้วแก้ไม่ได้
- บทบาท `STAFF` ได้เฉพาะสิทธิ์บันทึกภาระงานของตนเอง

### Database

- `20261128020000_phase6_budget_workload` — 13 ตาราง, 6 enum และคอลัมน์ `projects.objective`
- `20261128020100_phase6_budget_workload_integrity` — check constraint, trigger และ index

## [0.5.0] — 2026-11-28

### Added — Phase 5: IT Service & Asset Management

- Helpdesk: เลขที่เรื่องต่อปีงบประมาณ, หมวดหมู่กำหนดหน่วยผู้รับ, มอบหมายพร้อมประวัติ,
  escalation, ความคิดเห็นสาธารณะ/ภายใน, ไฟล์แนบ, ผู้แจ้งยืนยันและให้คะแนน
- SLA ตามความสำคัญและหมวดหมู่ พร้อมการหยุดนาฬิกาขณะรอ
- ทะเบียนทรัพย์สิน: รหัสอัตโนมัติที่แก้ไม่ได้, หมวด/สถานที่, การโอน, ประวัติสถานะ,
  งานซ่อมบำรุง และหน้ารายงาน
- ห้องปฏิบัติการ: ทะเบียนห้อง, เครื่องจากทะเบียนทรัพย์สิน, การตรวจห้อง, บันทึกการใช้
- โครงสร้างพื้นฐาน: ทะเบียนระบบและบริการ, เครือข่ายย่อยและ IP, incident, งานบำรุงรักษา
- Permission เพิ่ม 17 รายการ (รวม 67) และ SLA ตั้งต้น 4 นโยบาย (ค่าตัวอย่าง)
- คอมโพเนนต์กลาง `DataTable`, `RecordList`, `FileUploadForm`, `MaintenanceClosure`

### Fixed

- **เวลาถูกเก็บคลาดเมื่อ PostgreSQL ไม่ได้ตั้งเป็น UTC** (ตั้งแต่ Phase 1): ทุก connection
  ตั้ง session เป็น UTC แถวที่เขียนไว้ก่อนหน้าบนฐานลักษณะนี้ **ไม่ถูกแก้** และจะแสดงช้าลง
  7 ชั่วโมง (ดู DEVELOPMENT_STATUS.md)

### Changed

- route permission และเมนูรองรับ "มีสิทธิ์ข้อใดข้อหนึ่ง"
- ช่องกรอกฟอร์มและ CSS ของระเบียนย้ายจาก work-management ไป `components/common`

### Security

- ผู้แจ้งไม่เห็นบันทึกภายในและเหตุผล escalation
- ผู้แก้ไขยืนยันหรือปิดเรื่องแทนผู้แจ้งเองไม่ได้
- การโอนทรัพย์สินต้องมีสิทธิ์ครอบคลุมทั้งต้นทางและปลายทาง
- URL ของบริการรับเฉพาะ `http`/`https`

### Database

- `20261128010000_phase5_it_service` — 24 ตาราง และ 13 enum
- `20261128010100_phase5_it_service_integrity` — check constraints, partial unique
  indexes, exclusion constraints และ trigger กันการแก้/ลบประวัติ

## [0.4.0] — 2026-11-28

### Added — Phase 4: Work Management

- แผนงานและโครงการพร้อมวงจรสถานะ และความคืบหน้าที่คำนวณจากงานจริง
- งานและภารกิจ: เลขที่งานต่อปีงบประมาณ, 10 สถานะ, 4 ระดับความสำคัญ,
  ผู้รับผิดชอบหลายคนพร้อมประวัติการมอบหมาย, งานที่ต้องทำก่อน
- รายงานความคืบหน้า พักงาน ส่งงาน ความคิดเห็น และไทม์ไลน์
- ขั้นตอนอนุมัติ 1–5 ขั้น (ผู้บังคับบัญชาหรือบทบาท), ส่งกลับแก้ไข, ส่งใหม่, คิวรอตรวจ
- ไฟล์หลักฐานผ่าน S3-compatible storage หรือ local disk พร้อมตรวจชนิดไฟล์และ SHA-256
- แดชบอร์ดงาน และการ์ดสรุปงานบนแดชบอร์ดหลัก
- `ActionForm` ที่คงค่าในฟอร์มเมื่อ action ถูกปฏิเสธ
- Permission เพิ่ม 12 รายการ (รวม 50)
- dependency ใหม่: `@aws-sdk/client-s3`

### Security

- ขอบเขตข้อมูลของงานคำนวณจากบทบาทที่ให้ permission นั้นเท่านั้น
- ลบบทบาทที่ขั้นตอนอนุมัติอ้างอยู่ไม่ได้

### Database

- `20261127165604_phase4_work_management` — 13 ตาราง และ 7 enum
- `20261127170000_phase4_work_integrity` — check constraints, partial unique indexes และ
  trigger กันการแก้/ลบประวัติ

### Changed

- เปลี่ยนฟอนต์ของระบบจาก Sarabun เป็น Anuphan (self-host ผ่าน `@fontsource/anuphan`)
- เปลี่ยนมาใช้ธีม default ของ Ant Design แทนธีมสีน้ำเงินสถาบัน (กำหนดทับเฉพาะฟอนต์)

## [0.3.0] — 2026-11-27

### Added — Phase 3: Organization & Core Management

- หน่วยงานแบบลำดับชั้น, ตำแหน่ง, ทีมงาน, ทะเบียนบุคลากร และการเชื่อมบัญชีผู้ใช้กับบุคลากร
- ประวัติการดำรงตำแหน่งและสมาชิกทีมแบบมีช่วงวันที่ (ไม่ลบแถวเดิม)
- ปีงบประมาณไทย (คำนวณ 1 ต.ค.–30 ก.ย. จากปี พ.ศ.) และข้อมูลหลักกลาง พร้อมฟอร์มแก้ไข
- Data scope (ALL/DEPARTMENT/TEAM/SELF) บังคับใช้ที่ service ทั้งฝั่งอ่านและฝั่งเขียน
- ค้นหา/กรอง/เรียง/แบ่งหน้าฝั่ง server สำหรับหน่วยงาน ตำแหน่ง ทีม และบุคลากร
- Permission catalog เพิ่มเป็น 38 รายการ

### Database

- `20261127075806_phase3_organization_core` — 9 ตาราง และ 2 enum
- `20261127075813_phase3_organization_constraints` — check constraints และ partial unique indexes
- `20261127160000_phase3_history_integrity` — exclusion constraints กันช่วงเวลาซ้อน
  (ใช้ extension `btree_gist`), FK ของประวัติเป็น `RESTRICT`, check ช่วงปีงบประมาณไทย

### Fixed — ข้อบกพร่องจาก Phase 1–2 ที่พบเมื่อทดสอบด้วยเบราว์เซอร์จริง

- หน้าแดชบอร์ด โปรไฟล์ สถานะระบบ รายละเอียดผู้ใช้/บทบาท และตั้งรหัสผ่านใหม่
  ใช้ `Typography.*` / `List.Item` / `Empty.*` ใน Server Component ทำให้ render ไม่ได้
- ปุ่มยืนยันปิด/เปิดบัญชี ปลดล็อก บังคับออกจากระบบ และลบบทบาท กดแล้วไม่ submit
  (ปุ่มของ Ant Design มีค่า default เป็น `type="button"`)
- หน้าที่ถูก prerender เช่น `/forgot-password` ถูก CSP บล็อก JavaScript ทั้งหมด
  เพราะไม่มี nonce — เปลี่ยนให้ทุกหน้า render ต่อ request
- Breadcrumb หน้า `/profile` แสดง "ไม่พบหน้าที่ต้องการ"
- Docker Compose: PostgreSQL 18 ไม่ขึ้นเพราะ mount volume ผิด path

### Fixed — ข้อบกพร่องในโค้ด Phase 3 ฉบับร่าง

- ปุ่มยืนยันของ Phase 3 ไม่ทำงาน (สาเหตุเดียวกับข้างต้น)
- scope `SELF`/`TEAM` เขียนข้อมูลได้ (รวมถึงเปลี่ยนตำแหน่งของตนเอง) และ scope
  `DEPARTMENT` สร้าง/ย้ายหน่วยงานออกนอกขอบเขตได้
- รายละเอียดหน่วยงาน/ตำแหน่งแสดงบุคลากรนอกขอบเขต
- ช่วงประวัติซ้อนกันได้, ใส่วันที่ล่วงหน้าได้, "วันนี้" คำนวณตาม UTC แทน Asia/Bangkok
- การย้ายหน่วยงานพร้อมกันสร้าง cycle ได้
- ปีงบประมาณกำหนดช่วงวันที่ใดก็ได้
- ใช้หน่วยงาน/ตำแหน่ง/ทีมที่ปิดใช้งานแล้วได้
- แก้รหัสข้อมูลหลักของระบบได้
- หัวหน้าทีม (scope TEAM) เพิ่มสมาชิกใหม่ไม่ได้
- หน้ารายละเอียดแปลง error ทุกชนิด (รวมฐานข้อมูลล่ม) เป็น 404

### Tests

- 34+ ไฟล์: integration กับ PostgreSQL จริงสำหรับโครงสร้าง ประวัติ data scope list query
  ปีงบประมาณ/ข้อมูลหลัก และสิทธิ์ของ Server Action ทุกตัวใน Phase 3
- guard test กัน Ant Design compound component ใน Server Component และกัน static prerender

## [0.2.0] — 2026-11-27

### Added — Phase 2: Authentication & Authorization

#### Authentication (Auth.js v5)

- Auth.js `next-auth@5.0.0-beta.32` + JWT session strategy + `/api/auth/[...nextauth]`
- Credentials provider (username หรืออีเมล) และ Google OAuth provider
- Google policy: ตรวจ `email_verified`, จำกัดโดเมน/allowlist/denylist,
  opt-in auto-provision, account linking ที่ปลอดภัย (ไม่เชื่อมจากอีเมลที่ยังไม่ยืนยัน)
- Argon2id password hashing + dummy-hash timing equalization
- Password policy (10–128 ตัวอักษร, 3/4 character classes, blocklist)
- Redis login rate limiting + DB account lockout (5 ครั้ง / 15 นาที)
- Session maxAge 8 ชั่วโมง + session revocation ด้วย `session_version`
- Password reset (single-use SHA-256 token, 60 นาที) / change password / admin reset
- หน้า `/login`, `/forgot-password`, `/reset-password`, `/profile` (ภาษาไทย)

#### Authorization

- RBAC: `roles`, `permissions`, `role_permissions`, `user_roles` + seed 8 บทบาท
- Permission catalog 16 รายการ + wildcard support
- Multiple roles + data scope (ALL/DEPARTMENT/TEAM/SELF) ต่อ role assignment
- Server guards (`requireAuth` / `requirePermission`) ตรวจจาก DB ทุก request
- Proxy ตรวจ token claim เพื่อตอบ 307/403 ตั้งแต่ต้นทาง
- Protected APIs: `/api/me`, `/api/system/users`

#### Administration UI

- `/system/users` (list/create/detail/edit/status/unlock/force sign-out/reset password)
- `/system/roles` (list/create/detail/permission matrix/delete)
- `/system/audit-logs`, `/system/login-history`
- ป้องกัน self-deactivation และการลบ SUPER_ADMIN คนสุดท้าย

#### Security

- Nonce-based CSP ใน production (`src/proxy.ts`) + `strict-dynamic`
- Security headers เดิมทั้งหมด + HSTS
- Audit log + login history สำหรับ auth และ mutation สำคัญ
- Secret scan ของ build output ผ่าน

#### Database

- Migration `20261127054020_phase2_identity_rbac`
  (users, user_profiles, auth_accounts, roles, permissions, role_permissions,
  user_roles, login_history, audit_logs, password_reset_tokens)
- Migration `20261127054027_phase2_identity_constraints` (check constraints)
- Seed permissions 16 / roles 8 / bootstrap administrator (idempotent)

#### Tests

- เพิ่ม unit tests: password policy/hashing, permissions/scope, auth policy,
  Google policy, access builder, schemas, role definitions, navigation, rate limit
- เพิ่ม integration tests กับ PostgreSQL + Redis จริง: user/role services,
  credentials login + lockout, Google link/provision, password reset/change
- รวม **134 tests** (17 files) ผ่านทั้งหมด

### Security

- ไม่มี secret ฝั่ง client; ตรวจ `.next/static` และ server bundle แล้ว
- Login history + audit log พร้อม IP/user agent
- Password reset token เก็บเป็น hash, ใช้ครั้งเดียว, มีอายุ
- Rate limiting และ account lockout ทำงานร่วมกัน

### Fixed

- Env validation รองรับค่าว่างของ optional variables (`AUTH_SECRET=`,
  `AUTH_GOOGLE_ID=`, `AUTH_GOOGLE_SECRET=`, `ALLOWED_EMAILS=`, `S3_*=` ฯลฯ)
  โดยถือว่า "ไม่ตั้งค่า" — แก้ runtime error เมื่อใช้ `.env` ที่คัดลอกจาก
  `.env.example` โดยยังไม่กรอก Google OAuth
- เพิ่ม `parseEnv()` แยกจาก process environment เพื่อทดสอบกฎ validation ได้โดยตรง

### Known limitations

- Google OAuth ยังไม่ได้ทดสอบ round-trip กับ Google จริง (ไม่มี credentials)
- ยังไม่มี email delivery สำหรับ password reset (Phase 8)
- Data scope พร้อมใน schema แต่ยังไม่กรองข้อมูลองค์กร (Phase 3)
- CSP ยังอนุญาต `style-src 'unsafe-inline'` สำหรับ Ant Design (Phase 8)
- Docker runtime ยังไม่ได้ทดสอบในสภาพแวดล้อมนี้

## [0.1.0] — 2026-11-27

### Added — Phase 1: Foundation & Architecture

- โครงสร้าง Next.js 16 App Router + TypeScript 5.9 strict (ESM)
- Ant Design 6 + `@ant-design/nextjs-registry` + ธีมกลาง + locale `th_TH`
- ฟอนต์ Sarabun แบบ self-host (`@fontsource/sarabun`)
- Application shell: collapsible sidebar, header, breadcrumb, footer, mobile drawer
- Navigation config ครอบคลุม 12 โมดูล พร้อมระบุ Phase ที่จะเปิดใช้งาน
- Prisma ORM 7 + PostgreSQL + `@prisma/adapter-pg` + generated client
- Migration `20261127052127_init_foundation` (ตาราง `system_settings`)
- Seed ข้อมูลตั้งต้น (ชื่อหน่วยงาน, ปีงบประมาณ, locale)
- Redis client (lazy connect) + health probes
- `GET /api/health` และหน้า `/system/health`
- Dashboard แสดงสถานะระบบและปีงบประมาณ พ.ศ. จากข้อมูลจริง
- Zod env validation, pino structured logging พร้อม redaction
- Security headers + CSP baseline + HSTS (production)
- Dockerfile multi-stage (dev/builder/migrate/runner) และ docker-compose สำหรับพัฒนา
- Vitest + React Testing Library (13 tests)
- เอกสาร ARCHITECTURE, ADR 4 ฉบับ, ERD, migration strategy,
  security baseline, deployment (local/Coolify), README

### Security

- ไม่มี secret ฝั่ง client; env validation ฝั่ง server
- Log redaction สำหรับ password/token/cookie/authorization
- Health endpoint ไม่เปิดเผย error ภายใน
- Container รันด้วย non-root user

### Known limitations

- ยังไม่มี authentication (Phase 2)
- CSP ยังอนุญาต `unsafe-inline` (จะเปลี่ยนเป็น nonce-based)
- Docker runtime ยังไม่ได้ทดสอบในสภาพแวดล้อมนี้ (daemon ไม่ทำงาน)
