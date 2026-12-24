# DEVELOPMENT_STATUS — SRU-CCMS

อัปเดตล่าสุด: 2026-11-30 (Asia/Bangkok) · เวอร์ชัน 0.8.0

## ระหว่างทำ: ปรับหน้าจอด้วย Ant Design

อยู่บน branch `feat/antd-redesign` ยังไม่ push และยังไม่ merge เข้า `main`
รายละเอียดใน [ADR-0012](docs/architecture/adr/0012-antd-redesign.md) และ `CHANGELOG.md`
กติกาใน service, Zod schema, สิทธิ์ และฐานข้อมูลไม่เปลี่ยน

| การตรวจสอบ (2026-12-24) | ผล |
|---|---|
| format:check · lint · typecheck · build | ✅ |
| Vitest: หน้าจอและตรรกะ (`tests/unit`) | ✅ 897 ผ่าน |
| Vitest: ฐานข้อมูลและ service (นอก `tests/unit`) | ✅ 1,015 ผ่าน, ข้าม 2 (S3) |
| Playwright E2E + axe | ✅ 17/17 |

ชุดฐานข้อมูลรันก่อนการแก้หน้าจอสองจุดสุดท้าย (ขนาดตัวเลขบนมือถือ และการกด Enter ในช่องวันที่)
ยังไม่ได้ทดสอบกับโปรแกรมอ่านหน้าจอจริง และหน้าจอใหม่ยังไม่ได้รับการตรวจรับ

## สรุป

| Phase | สถานะ |
|---|---|
| Phase 1 — Foundation & Architecture | ✅ เสร็จสิ้น (บั๊ก timezone พบและแก้ใน Phase 5) |
| Phase 2 — Authentication & Authorization | ✅ เสร็จสิ้น · Google OAuth ยังไม่ทดสอบกับ Google จริง |
| Phase 3 — Organization & Core Management | ✅ เสร็จสิ้น (นโยบาย ADR-0005 ยังไม่ได้รับการยืนยันรายข้อ) |
| Phase 4 — Work Management | ✅ เสร็จสิ้น (นโยบาย ADR-0006 ยังไม่ได้รับการยืนยันรายข้อ) |
| Phase 5 — IT Service & Asset Management | ✅ เสร็จสิ้น (นโยบาย ADR-0007 ยังไม่ได้รับการยืนยันรายข้อ) |
| Phase 6 — Project, Budget & Workload | ✅ ผ่าน Acceptance Criteria (นโยบาย ADR-0008 รอยืนยัน) |
| Phase 7 — Calendar, KPI & Reporting | ✅ ผ่าน Acceptance Criteria (ตรวจ 2026-11-30; นโยบาย ADR-0009 รอยืนยัน) |
| **Phase 8 — Integration & Quality Assurance** | ✅ **ผ่าน Acceptance Criteria — รอตรวจรับ** (มีข้อจำกัดด้านล่าง) |
| Phase 9 — Production Deployment | ⏸ ยังไม่เริ่ม |

งานของ Phase 7 และ 8 อยู่ใน commit เดียวกัน `a0bda2e` บน branch
`feat/phase-7-calendar-kpi-reporting` (ยังไม่ push และยังไม่ merge เข้า `main`)

⚠️ **ก่อนใช้ฐาน development:** `sru_ccms_dev` ยังไม่ได้ apply migration ของ Phase 7–8
(4 รายการ ตรวจด้วย `pnpm db:status`) ต้องรัน `pnpm db:deploy` แล้ว `pnpm db:seed`
และเริ่ม `pnpm dev` ใหม่ มิฉะนั้นทุกหน้าจะ error เพราะส่วนหัวอ่านตารางการแจ้งเตือน

รายละเอียดผลของ Phase 6 และก่อนหน้า: ดูไฟล์นี้ที่ commit `15a7f99`

## ผลตรวจ Phase ก่อนหน้า: Phase 7 (ก่อนเริ่ม Phase 8)

session ที่พัฒนา Phase 7 หยุดก่อนปรับเอกสาร ผลด้านล่างมาจากการรันตรวจใหม่บนโค้ดนั้น
ก่อนเริ่มลงโค้ด Phase 8 · เอกสาร: [ADR-0009](docs/architecture/adr/0009-calendar-kpi-reporting.md),
[API](docs/api/phase7-calendar-kpi-reporting.md)

| เกณฑ์ Phase 7 | ผล | หลักฐาน |
|---|---|---|
| Reports can be filtered by fiscal year | ✅ | `reports.test.ts` (ตัดที่ 30 ก.ย./1 ต.ค. เวลาไทย) · browser ขั้น 9 |
| KPI values are calculated consistently | ✅ | `kpi.test.ts`, `kpi-rules.test.ts` · browser ขั้น 3: เท่ากันทุกหน้าและตรงกับ SQL |
| Dashboard values match database records | ✅ | `reports.test.ts` เทียบกับการนับตรง · browser ขั้น 7 |
| Exported reports match selected filters | ✅ | อ่าน xlsx/pdf กลับมาเทียบแถว · browser ขั้น 8 |

- typecheck, lint, format, build ผ่าน · เทสต์ทั้งชุด 1,658 ผ่าน ข้าม 2 (S3)
- migration บนฐานเปล่าไม่มี drift, seed สองรอบจำนวนข้อมูลเท่าเดิม
- browser acceptance 13/13 บน standalone build, console error 0
- mutation check 36 จุด: หลุด 4 จุด (จำกัดแดชบอร์ดตามหน่วยงาน, นาฬิกา SLA ที่หยุดพัก,
  บันทึกบำรุงรักษาแทนผู้อื่น, ข้ามรอบโดยผู้จัดการนอกหน่วย) เป็นช่องว่างของเทสต์
  เติมเทสต์ 4 ข้อแล้วจับได้ครบ · script เดิมรายงาน `caught 0/36` ผิดเพราะรหัสสี ANSI
  และ output ถูกตัดที่ 1 MB จึงแก้ script ก่อนนับผล

## Phase 8 — Acceptance Criteria

| เกณฑ์ | ผล | หลักฐาน |
|---|---|---|
| Critical workflows pass tests | ✅ | E2E 17/17 บน production build + worker + SMTP: งาน (มอบหมาย → ส่งกลับ → เสร็จ), helpdesk ครบวงจร, ภาระงาน, รายงาน/export, รีเซ็ตรหัสผ่านทางอีเมล, API token, การปฏิเสธสิทธิ์ · Vitest 1,764 ผ่าน (งบประมาณคุมโดยเทสต์ integration ของ Phase 6 ไม่มี E2E) |
| No critical or high severity security findings remain | ✅ ภายในขอบเขตที่ตรวจ | ดู "ความปลอดภัย" ด้านล่าง · **ไม่ใช่ penetration test โดยผู้ตรวจอิสระ** |
| Background jobs are processed reliably | ✅ | `worker.test.ts` (Redis/SMTP จริง): worker ไม่ทำงานตอนเข้าคิว, Redis ข้อมูลหาย, worker 2 ตัวไม่ส่งซ้ำ, SMTP ปฏิเสธแล้วส่งใหม่, สแกนค้างไม่บล็อกอีเมล · `email-delivery.test.ts`: retry/backoff/`FAILED`/ส่งใหม่/กู้งานค้าง · `reminders.test.ts`: สแกนซ้อนกันแจ้งครั้งเดียว · Docker: ส่งได้หลังรีสตาร์ต Redis, หยุดแบบ graceful exit 0 |
| Error handling and logging work correctly | ✅ | API ตอบ error โดยไม่เปิดเผยรายละเอียดภายใน (`api-v1.test.ts`) · `request-guards.test.ts`, `auth-logger.test.ts`: error ที่ไม่มีผู้จัดการและของ Auth.js เข้า logger กลางโดยไม่มี query string/header/token · งานล้มเหลวมี log และเห็นในหน้าตั้งค่า · image สุดท้ายรอบ smoke: log ระดับ warn ขึ้นไป 0 รายการ |

## Phase 8 — Deliverables

| Task | สิ่งที่ส่งมอบ |
|---|---|
| Notifications | 18 ประเภท เขียนใน transaction เดียวกับการเปลี่ยนแปลง, กระดิ่งบนส่วนหัว, ศูนย์แจ้งเตือน, ตั้งค่าอีเมลรายบุคคล |
| Redis และ BullMQ | worker แยก process, 3 คิว, งานตามเวลา (relay 15 วินาที, เตือนกำหนด 15 นาที, ล้างข้อมูลรายวัน), heartbeat, Docker target `worker` |
| Email | outbox ใน PostgreSQL, retry สูงสุด 5 ครั้ง, SMTP ผ่าน environment, รีเซ็ตรหัสผ่านทางอีเมล (payload เข้ารหัส) |
| API integration layer | `/api/v1` (me, tickets อ่าน/สร้าง, tasks อ่าน), โทเค็นจำกัด scope, หน้าจัดการ |
| System settings (M12) | `/system/settings`: การแจ้งเตือนและสถานะงานพื้นหลัง · ไม่มีเมนูที่ปิดไว้เหลือแล้ว |
| Unit / integration tests | เพิ่ม 102 เทสต์ (รวมเป็น 1,766) |
| End-to-end tests | Playwright 17 เทสต์ (`tests/e2e/`) |
| Security testing | เทสต์เชิงโครงสร้าง, E2E ด้านความปลอดภัย, audit, ตรวจ secret และ image |
| Performance testing | k6 + ข้อมูลปริมาณมาก (`tests/performance/`) |
| Accessibility review | axe WCAG 2.1 A/AA, คีย์บอร์ดหน้าเข้าสู่ระบบ, ความกว้างมือถือ |

แผนและการตัดสินใจ: [ADR-0010](docs/architecture/adr/0010-integration-quality.md) ·
API: [docs/api/phase8-integration.md](docs/api/phase8-integration.md)

## ปัญหาที่พบจากการตรวจคุณภาพและแก้แล้ว

| ปัญหา | พบจาก | การแก้ |
|---|---|---|
| `effect` (ผ่าน `prisma`) ช่องโหว่ระดับ **high** | `pnpm audit` | override 3.22.1 |
| rate limit ของคำขอแรกหลังเริ่ม server ถูกข้าม (known issue 17 เดิม) | เทสต์ทำซ้ำอาการ | รอ Redis พร้อมแบบมีเวลาจำกัด |
| งานเตือนกำหนดใช้ **279 วินาที** (รอบที่ไม่มีอะไรทำ 128 วินาที) และบล็อกอีเมลกับ heartbeat | load test | แยกคิว relay, อ่านรายการที่เตือนแล้วเป็นชุด, คำนวณสิทธิ์ครั้งเดียวต่อรอบ → **5.8 / 0.1 วินาที** |
| contrast ต่ำกว่า 4.5:1 หลายจุด (สีเริ่มต้นของ Ant Design), progress ไม่มีชื่อ, ลิงก์โลโก้, ตารางเลื่อนด้วยคีย์บอร์ดไม่ได้ | axe | theme token, CSS ของ Tag, ARIA |
| Auth.js พิมพ์ stack trace ทุกครั้งที่รหัสผ่านผิด; error ที่ไม่มีผู้จัดการไม่เข้า logger กลาง | อ่าน log ตอนรัน E2E | logger ของ Auth.js และ `instrumentation.ts` |
| log การรีเซ็ตรหัสผ่านบันทึกตัวอักษร 8 ตัวแรกของอีเมล/ชื่อผู้ใช้ในชื่อ `identifierHash` | อ่านโค้ด | ใช้ hash จริง |
| ไม่มี rate limit การอัปโหลด (known gap ของ Phase 8) | security baseline | 30 ครั้ง/10 นาที ต่อบัญชี |
| แดชบอร์ดแสดงปุ่มสถานะระบบแก่ผู้ไม่มีสิทธิ์ (known issue 24 เดิม) | รายการคงค้าง | ตรวจสิทธิ์ก่อนแสดง |

## การเปลี่ยนแปลงฐานข้อมูล

| Migration | เนื้อหา |
|---|---|
| `20261130010000_phase8_notifications_integration` | `notifications`, `notification_deliveries`, `notification_preferences`, `api_tokens`, 3 enum |
| `20261130010100_phase8_notifications_integrity` | check constraint และ trigger (ลิงก์ภายใน, แก้ได้เฉพาะ `read_at`, สถานะการส่ง, scope/อายุ/การเพิกถอนโทเค็น) |

- สร้างใหม่อย่างเดียว ไม่ลบหรือแก้ตารางเดิม · การตั้งค่าเก็บใน `system_settings`
- Seed: permission เพิ่ม 2 (รวม 91)
- ERD: [docs/database/erd.md](docs/database/erd.md)

## การเปลี่ยนแปลง API

- Route Handler ใหม่: `GET /api/v1/me`, `GET|POST /api/v1/tickets`,
  `GET /api/v1/tickets/{ticketId}`, `GET /api/v1/tasks`
- Route อัปโหลด 3 ตัวตอบ `429 UPLOAD_RATE_LIMITED` เมื่อเกินอัตรา
- proxy ยกเว้น `/api/v1/` จากการตรวจ session (แต่ละ handler ตรวจ bearer token)
- Server Actions ใหม่ 7 ตัว · หน้าใหม่ 4 หน้า

## ไฟล์ของ Phase 8

**ใหม่**

- `src/modules/{notification,integration}/`, `src/worker/`, `src/instrumentation.ts`
- `src/lib/{mail,queue}/`, `src/lib/security/{seal,upload-limit}.ts`, `src/lib/auth/logger.ts`
- `src/app/api/v1/`, `src/app/(dashboard)/{notifications,system/settings,system/api-tokens}/`
- `prisma/migrations/20261130010000_*`, `20261130010100_*`
- `tests/integration/phase8/`, `tests/unit/phase8/`, `tests/e2e/`, `tests/performance/`,
  `tests/integration/helpers/smtp.ts`, `tests/integration/system/redis-rate-limit.test.ts`,
  `tests/unit/lib/auth-logger.test.ts`, `playwright.config.ts`
- ADR-0010, `docs/api/phase8-integration.md`

**แก้ไขหลัก:** service ของ task, approval, ticket, workload (เรียกการแจ้งเตือน),
`work-context-service` (ใช้ transaction client ได้), reset password, Redis/rate limit,
route อัปโหลด, proxy, header/เมนู/สิทธิ์, theme/CSS, `DataTable`, `Pagination`,
Dockerfile, compose, `.env.example`, ignore files, เอกสาร

**เทสต์เดิมที่แก้:** helper ล้างฐานข้อมูล, เลขเวอร์ชัน, และเทสต์เมนู 2 ข้อที่ต้องมีเมนู
"Phase อนาคต" (ไม่เหลือแล้ว) แทนด้วยกติกาว่ากลุ่มที่ไม่มีสิทธิ์เลยต้องถูกซ่อน

**Dependency:** `bullmq` 6.7.10, `nodemailer` 10.6.1; `tsx` ย้ายเป็น dependency;
dev: `@playwright/test`, `@axe-core/playwright`, `smtp-server`, `@types/smtp-server`

- pnpm เตือน peer: `next-auth` ระบุ `nodemailer` 7–8 เป็น **optional** สำหรับ email provider
  ที่ระบบไม่ได้ใช้ ส่วน nodemailer 8 ล่าสุดมีช่องโหว่ high จึงใช้ 10.6.1
- มีคำเตือน deprecated: `eslint` 9.39.5 (มีอยู่ก่อน) และ `node-abort-controller`
  (subdependency ของ `bullmq`)

## ผลการตรวจสอบ

| การตรวจสอบ (โค้ดสุดท้าย) | ผล |
|---|---|
| format:check · lint · typecheck · build | ✅ |
| Vitest บน PostgreSQL ในเครื่อง + Redis | ✅ 1,764 ผ่าน, ข้าม 2 (S3) รวม 1,766 |
| Playwright E2E + axe | ✅ 17/17 |
| `pnpm audit` | ✅ No known vulnerabilities |
| Docker image web + worker สุดท้าย: migrate ฐานเปล่า, seed, health, อีเมลรีเซ็ตข้าม container, uid 1001, ไม่มี `.env` | ✅ |

ผลจากรอบก่อนโค้ดสุดท้าย:

| การตรวจสอบ | ผล | สิ่งที่เปลี่ยนหลังรอบนั้น |
|---|---|---|
| Vitest บน PostgreSQL 18 ใน Docker (UTC) + Redis ใน Docker | ✅ 1,757 ผ่าน, ข้าม 2 | เพิ่มเทสต์ upload limit/logging และเทสต์ปิดช่องว่าง |
| drift check, seed 2 รอบ บนฐาน Docker | ✅ | ไม่มีการแก้ schema |
| Docker: อีเมลหลังรีสตาร์ต Redis, หยุด worker graceful | ✅ | ส่วน worker ไม่ได้แก้ |
| Load test (ตารางด้านล่าง) | ✅ | upload limit, logging, สีอันตราย (ไม่อยู่ในเส้นทางที่วัด) |
| Mutation check Phase 8 33 จุด | ✅ จับครบ | รอบแรกจับ 30; หลุด 3 (อำนาจผู้อนุมัติ, ผู้ตรวจ, สั่งส่งใหม่) เป็นช่องว่างของเทสต์ เติมแล้วจับครบ |

### Load test

เครื่องพัฒนาเครื่องเดียว (server, ฐานข้อมูล, k6 อยู่ด้วยกัน) · ข้อมูล: งาน 30,000,
ticket 30,000, audit 300,000, การแจ้งเตือน 150,000, ผู้ใช้ 601 · ผู้ดูแลระบบ (scope `ALL`)
· ทีละ endpoint 20 วินาที, 10 VUs (รายงาน 2 VUs) · เกณฑ์เวลาเป็นค่าที่กำหนดขึ้นในงานนี้
Master Prompt ไม่ได้ระบุ · check ผ่าน 100%

| Endpoint | p95 | เกณฑ์ |
|---|---|---|
| `/api/health` | 26 ms | 500 ms |
| `/dashboard` | 877 ms | 2 s |
| `/work/tasks` | 749 ms | 2 s |
| `/helpdesk/tickets` | 806 ms | 2 s |
| `/notifications` | 370 ms | 2 s |
| `/system/audit-logs` | 506 ms | 2 s |
| `/reports/executive` | 392 ms | 8 s |
| `/reports/tasks` | 2.96 s | 8 s |
| `/api/v1/tickets` (เฉพาะคำตอบ 200) | 194 ms | 1.5 s |

- `http_req_failed` 49.9% ในผล k6 คือ `429` จาก rate limit ของ API ตามที่ออกแบบ
- **ยังไม่ได้วัด:** รายงานงบประมาณและภาระงานกับข้อมูลมาก, การ export ไฟล์ใหญ่ใต้โหลด,
  การเขียนพร้อมกันจำนวนมาก, การแจ้งผู้อนุมัติเมื่อมีผู้มีสิทธิ์หลายร้อยคน, soak test

### วิธีการเขียนเทสต์ (ข้อยกเว้นจาก TDD)

- เห็น fail ก่อนโค้ด: rate limit และการแยกคิว relay (อาการจริง), กติกาฐานข้อมูล 11/11,
  สิทธิ์/เมนู/route, upload limit, logger; ชุดการแจ้งเตือน อีเมล worker และ reminders
  fail ครั้งแรกด้วย "ยังไม่มีโมดูล"
- **API v1:** เขียนเทสต์ก่อนโค้ด แต่ไม่ได้รันให้เห็น fail (ยืนยันภายหลังด้วย mutation)
- หน้าจอไม่ได้ทำแบบ TDD (ตรวจด้วย E2E และ axe; ข้อแก้ accessibility ใช้ axe เป็นเทสต์ที่ fail)
- เทสต์โครงสร้างความปลอดภัยและ E2E ส่วนใหญ่เขียนหลังโค้ด
- การลด query ของงานเตือนยืนยันด้วยการวัดเวลา ไม่มีเทสต์นับ query
- E2E รอบแรกผ่าน 11/17: บั๊กของเทสต์ (ไม่รอ Server Action ตอบ, path ผิด) และบั๊กจริง
  ด้าน accessibility

### สิ่งที่เกิดระหว่างงาน

เมื่อเริ่มงานพบอีก session กำลังปิด Phase 7 และมี mutation run ค้าง จึงหยุดถามก่อนแก้ไฟล์
ผู้ใช้เลือกให้ session นี้รับช่วงต่อ

## ความปลอดภัย

ตรวจแล้ว: `pnpm audit` ทั้งหมดและ production, ค้นชื่อ/ค่า secret ใน client bundle,
ไฟล์ `.env` และรูปแบบกุญแจใน git, Docker image, เทสต์โครงสร้างของ Server Action และ
Route Handler ทุกตัว, E2E (anonymous, สิทธิ์ต่ำ, header/CSP nonce, open redirect, XSS,
ข้อความล็อกอินไม่เปิดเผยบัญชี, วงจรโทเค็น) และ mutation ของตัวป้องกัน
**ยังไม่ได้ทำ:** penetration test โดยผู้ตรวจอิสระ, DAST scanner, สแกน OS package ของ image

รายการ gap พร้อมระดับ: [security baseline](docs/security/security-baseline.md#known-gaps)

### ต้องตัดสินใจก่อนใช้งานจริง

1. **โทเค็น API ไม่ถูกเพิกถอน** เมื่อบังคับออกจากระบบหรือรีเซ็ตรหัสผ่าน และได้สิทธิ์เพิ่ม
   ตามบัญชีเจ้าของ ควรใช้บัญชีแยกต่อระบบ
2. ขอบเขตของ "API integration layer": ตีความเป็น REST ขาเข้าตามข้อ 5 ของ ADR-0010
   **ไม่มี outbound webhook** หรือการเชื่อมระบบของมหาวิทยาลัย (ยังไม่มีระบบปลายทางระบุไว้)
3. นโยบายการแจ้งเตือน: เก็บที่อ่านแล้ว 90 วัน/ทั้งหมด 365 วัน, ไม่เตือนงานเกินกำหนดเกิน
   30 วัน, อีเมลเปิดเป็นค่าเริ่มต้น
4. สีของระบบเข้มขึ้นเพื่อให้ผ่าน contrast (เปลี่ยนจาก ADR-0004)
5. ไม่มีการแยกหน้าที่ด้านงบประมาณ (คงค้างจาก Phase 6)
6. ขอบเขตตรวจภาระงาน: `DEPARTMENT` ใช้สังกัด ณ วันปฏิบัติ แต่ `TEAM` ใช้สมาชิกปัจจุบัน
7. บทบาท `STAFF` ที่มอบด้วย scope `ALL` เห็น ticket (รวมบันทึกภายใน) และทรัพย์สินทั้งหมด
8. หมวดรายจ่ายและค่า SLA ที่ seed เป็นค่าตัวอย่างที่ต้องยืนยัน

## Known issues / limitations

### Phase 8

1. อีเมลเป็น at-least-once: worker ตายหลัง SMTP รับแต่ก่อนบันทึก อาจได้ซ้ำหนึ่งฉบับ
2. อีเมลทดสอบกับ SMTP ทดสอบและ Mailpit เท่านั้น **ยังไม่ทดสอบกับ SMTP ของมหาวิทยาลัย**
   (TLS/การยืนยันตัว/SPF/DKIM)
3. ลิงก์รีเซ็ตรหัสผ่านที่ส่งครบ 5 ครั้งไม่สำเร็จจะถูกทิ้ง (มี log) ผู้ใช้ต้องขอใหม่
4. ศูนย์แจ้งเตือนไม่ real-time (อัปเดตเมื่อโหลดหน้า) ไม่มีการลบรายการเอง
5. หน้าตั้งค่าแสดงอีเมลที่ล้มเหลว 50 รายการล่าสุด; หน้าโทเค็นแสดง 200 โทเค็น
   และเลือกเจ้าของได้จากบัญชี 500 รายการแรก
6. API ไม่มี idempotency key; rate limit fail-open เมื่อ Redis ล่ม
7. Accessibility ตรวจด้วย axe (เฉพาะ serious/critical), คีย์บอร์ดหน้าเข้าสู่ระบบ และความกว้าง
   มือถือ **ยังไม่ได้ทดสอบด้วย screen reader** หรือคีย์บอร์ดครบทุก workflow
   และ axe ตรวจหน้าตามข้อมูลที่ E2E สร้าง ไม่ครบทุกสถานะ
8. E2E ใช้ Chrome อย่างเดียว; ยังไม่มี CI ที่รันชุดเทสต์อัตโนมัติ

### คงค้างจาก Phase ก่อนหน้า

9. ภาระงาน/งบประมาณ: ไม่มีเกณฑ์ขั้นต่ำต่อรอบ, ไม่ดึงจากงาน/ticket, ไม่มีการกันเงินหรือ
   ขั้นอนุมัติเบิกจ่าย; หน้าแผนงบ/แผนงาน/โครงการ/ทรัพย์สิน/ห้อง/ระบบไม่มีความคิดเห็นและไฟล์แนบ
10. ไม่มี escalation อัตโนมัติ; SLA นับ 24×7 (มีการแจ้งเตือนเกิน SLA แล้ว)
11. ~~ฟอร์ม/การ์ดที่หมดสิทธิ์ใช้หลังทำสำเร็จหายไปพร้อมข้อความยืนยัน~~ แก้แล้วใน ADR-0012
12. ตัวเลือกในฟอร์มจำกัดจำนวน (ค้นหาได้แล้วใน ADR-0012 แต่เฉพาะรายการที่โหลดมา); ไม่มีการตั้งค่าคอลัมน์; หน้า list ของ
    Phase 2 ไม่มีการเรียง; คิวรอตรวจและรายงานภาระงาน/งบโหลดข้อมูลทั้งหมด
13. ~~`SubmitButton` และ `ConfirmActionForm` ยังใช้ `loading` ของ Ant Design~~ แก้แล้วใน ADR-0012
14. ~~ช่องวันที่เป็นของ browser (ค.ศ. ตามเครื่อง)~~ แก้แล้วใน ADR-0012
15. **S3 ยังไม่ได้ทดสอบในรอบ Phase 7–8** (2 เทสต์ถูกข้าม; ผลล่าสุดที่ผ่านคือ Phase 6 กับ
    versitygw) และยังไม่ทดสอบกับผู้ให้บริการจริง; `/api/health` ไม่ตรวจ storage
16. Google OAuth ยังไม่ทดสอบจริง; CSP ยังใช้ `style-src 'unsafe-inline'`; ขณะทดสอบผ่าน HTTP
    `upgrade-insecure-requests` ทำให้มี console error จาก prefetch
17. Docker service `app` (target `dev`) ไม่ได้ทดสอบ; ยังไม่ deploy บน Coolify;
    Node ในเครื่องพัฒนา (26) ต่างจาก image (24 LTS)
18. ข้อมูลเก่าที่คลาด 7 ชั่วโมงจากบั๊กที่แก้ใน 0.5.0 (รวมใน `sru_ccms_dev`) ยังไม่ได้แก้
19. trigger ไม่กัน `TRUNCATE` บัญชีฐานข้อมูลใน production ไม่ควรมีสิทธิ์นี้

## งานที่เหลือ

- ตรวจรับ Phase 8 และยืนยันนโยบายข้อ 1–8
- push และ merge เข้า `main` เมื่อได้รับคำสั่ง
- apply migration และ seed บนฐาน development
- Phase 9 (Production Deployment) — **ยังไม่เริ่ม**: Coolify, worker service, S3, SMTP จริง,
  backup/restore, monitoring, rollback
