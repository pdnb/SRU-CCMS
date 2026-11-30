# Security Baseline — SRU-CCMS

เอกสารนี้สรุปมาตรการความปลอดภัยที่ implement แล้ว (Phase 1–2) และสิ่งที่วางแผนไว้
ตามลำดับ Phase

## Phase 1 — Implemented

### Secrets & environment

- Environment validation ฝั่ง server ด้วย Zod (`src/lib/validation/env.ts`)
- `server-only` guard ในโมดูลที่แตะ DB/Redis/logger/auth
- ไม่มี secret ใน client bundle (ตรวจด้วยการ grep `.next/static` และ server bundle)
- `.env` / `.env.*` ถูก ignore; เฉพาะ `.env.example` ที่ commit
- Docker รันด้วย non-root user (`nextjs:nodejs`, uid 1001)

### HTTP security headers

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` ปิด camera/microphone/geolocation/payment/usb
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-origin`
- `Strict-Transport-Security` (production)
- ปิด `X-Powered-By`

### Logging

- pino structured JSON
- Redaction: password, token, authorization, cookie, secret
- Health endpoint ไม่ส่ง error ภายในออกไป

## Phase 2 — Implemented

### Authentication

- **Auth.js v5 (next-auth 5.0.0-beta.32)** + JWT session strategy
- **Credentials**: username หรืออีเมล + รหัสผ่าน; ข้อความผิดพลาดไม่เปิดเผยว่ามีบัญชีหรือไม่
- **Google OAuth**:
  - ตรวจ `email_verified` (รับเฉพาะ boolean `true`)
  - จำกัดโดเมน `ALLOWED_EMAIL_DOMAINS` + `ALLOWED_EMAILS` / `DENIED_EMAILS` (deny ชนะ)
  - ไม่สร้างบัญชีอัตโนมัติ เว้นแต่ตั้ง `AUTH_GOOGLE_AUTO_PROVISION=true`
  - Account linking: เชื่อมเฉพาะอีเมลที่ยืนยันแล้วและยังไม่มี Google link
  - ไม่แทนที่ Google subject เดิม (กัน account takeover)
- **Argon2id**: memory 19,456 KiB, timeCost 2, parallelism 1, hashLength 32
- **Password policy**: 10–128 ตัวอักษร, 3 จาก 4 character classes,
  blocklist คำยอดนิยม, ห้ามมี username/email
- **Rate limiting (Redis)**: 30/15 นาทีต่อ IP และ 10/15 นาทีต่อ identifier
  (fail-open เมื่อ Redis ล่ม แต่ยังมี DB lockout เป็นชั้นป้องกัน)
- **Account lockout**: 5 ครั้งผิดติดกัน → ล็อก 15 นาที (เก็บใน DB)
- **Session**:
  - maxAge 8 ชั่วโมง, updateAge 15 นาที
  - Cookie `HttpOnly`, `SameSite=Lax`, `Secure` ใน production
  - Revocation ด้วย `users.session_version` (เปลี่ยนรหัส/สิทธิ์/ปิดบัญชี/force sign-out)
- **CSRF**: Auth.js built-in CSRF token สำหรับ sign-in/sign-out
- **Password reset**: token สุ่ม 32 bytes, เก็บ SHA-256 hash, ใช้ครั้งเดียว,
  อายุ 60 นาที; ไม่เปิดเผย token ใน production log
- **Password change**: ต้องยืนยันรหัสเดิม, ห้ามซ้ำรหัสเดิม, revoke ทุก session

### Authorization

- **RBAC**: 8 บทบาทเริ่มต้น + custom roles; 1 ผู้ใช้มีหลายบทบาทได้
- **Permission catalog** 16 รายการ (`module.resource.action`) เก็บใน DB
- **Data scope** ต่อ role assignment: `ALL` / `DEPARTMENT` / `TEAM` / `SELF`
  (มีผลจริงเมื่อมีข้อมูลองค์กรใน Phase 3)
- **Server-side checks**:
  - `getSessionAccess()` โหลด role/permission/status/sessionVersion จาก DB ทุก request
  - `requireAuth` / `requirePermission` / `requireAnyPermission` สำหรับ services/actions
  - Page guard → `/forbidden`
  - Route Handler → 401/403 JSON
  - Proxy (`src/proxy.ts`) ตรวจ signed JWT claim เพื่อ deny ตั้งแต่ต้นทาง
    (ไม่ใช่กลไกเดียว; ตรวจซ้ำกับ DB)
- **Server Actions** ทุกตัวตรวจ permission ก่อน mutation และเขียน audit log
- **UI hiding ไม่ใช่การควบคุมสิทธิ์** — เมนูที่ไม่มีสิทธิ์ถูกซ่อน แต่ server ยังคงตรวจ

### Audit & monitoring

- `login_history`: ทุกความพยายาม (สำเร็จ/ล้มเหลว, provider, IP, user agent, reason)
- `audit_logs`: mutation สำคัญของ user/role/auth พร้อม actor, before/after, IP, UA
- หน้า `/system/audit-logs` และ `/system/login-history` (อ่านอย่างเดียว)
- Log redaction ไม่ให้ password/token/cookie รั่ว

### Content Security Policy (nonce-based)

`src/proxy.ts` สร้าง CSP ต่อ request ใน production:

- `script-src 'self' 'nonce-<random>' 'strict-dynamic'`
- `style-src 'self' 'unsafe-inline'` (Ant Design CSS-in-JS — จะปิดใน Phase 8)
- `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`
- `connect-src 'self'`, `img-src 'self' data: blob: https://*.googleusercontent.com`
- `upgrade-insecure-requests` (production)
- Development ใช้ policy ที่ผ่อนปรนเพื่อให้ Turbopack HMR ทำงาน

### Input/Output & database

- Zod validation สำหรับทุก form/action/API input
- Prisma parameterized queries (ไม่มี raw SQL ที่รับ input โดยตรง)
- Check constraints ใน DB สำหรับ identity/format/counters
- Password reset token เก็บเป็น hash; ไม่เก็บ token ดิบ
- Route Handler คืน error แบบไม่เปิดเผย internals (`AppError` + generic 500)

## Phase 3 — Implemented

- Data scope บังคับใช้ใน service ทั้งอ่านและเขียน (ดู ADR-0005)
- การเชื่อมบัญชีผู้ใช้กับบุคลากรเปลี่ยน data scope ของบัญชีนั้น จึงจำกัดไว้ที่ scope `ALL`
- หน้ารายละเอียดตอบ 404 ทั้งกรณีไม่พบและอยู่นอก scope
- Server Action ของ Phase 3 ทุกตัวมีเทสต์ปฏิเสธผู้ไม่ล็อกอินและผู้ไม่มีสิทธิ์
- ทุกหน้า render ต่อ request เพื่อให้ nonce ของ CSP ใช้ได้
- `prisma.$executeRaw` ใช้เฉพาะ advisory lock ที่เป็นข้อความคงที่ ไม่รับ input

## Phase 4 — Implemented

### Work authorization

- ขอบเขตของแต่ละ permission มาจากบทบาทที่ให้ permission นั้นเท่านั้น (ADR-0006)
- ทุก mutation ของงานล็อกแถวก่อนตรวจสิทธิ์ สถานะ และหลักฐาน (กันการแข่งกัน)
- ห้ามอนุมัติงานที่ตนรับผิดชอบหรือเป็นผู้ส่ง แม้ทะเบียนบุคลากรของตนถูกระงับ;
  คนเดียวอนุมัติได้หนึ่งขั้นต่อรอบ
- รายการที่มองไม่เห็นตอบ 404

### File upload

- allowlist นามสกุล + ตรวจ magic bytes; ปฏิเสธ executable, HTML, SVG, archive และ Office ที่มีมาโคร
- จำกัด 10 MB (ตรวจ `Content-Length` และนับ byte ขณะอ่าน) และ 30 ไฟล์ต่องาน
- storage key สุ่ม; ชื่อไฟล์ถูกตัด path, อักขระควบคุม และอักขระกลับทิศข้อความ
- storage เป็น private (S3 หรือ directory นอก `public/`); ดาวน์โหลดผ่านระบบเท่านั้น
  แบบ `attachment` + `nosniff` และตรวจ SHA-256
- Route Handler ที่รับ POST ตรวจ `Origin` (CSRF) และบังคับเปลี่ยนรหัสผ่านก่อนใช้งาน

### Audit

- mutation ของงาน แผน โครงการ และ workflow บันทึก audit log ใน transaction เดียวกัน
- ประวัติงานและผลอนุมัติเป็น append-only ระดับฐานข้อมูล (trigger)
- `$queryRaw`/`$executeRaw` ของ Phase 4 เป็น tagged template ที่ผูกพารามิเตอร์

## Phase 5 — Implemented

- สิทธิ์ 17 รายการ, ขอบเขตต่อ permission, รายการนอกการมองเห็นตอบ 404
- การตั้งค่ากลาง (หมวด ticket, SLA, หมวด/สถานที่ทรัพย์สิน) ต้องมี scope `ALL`
- ผู้ใช้บริการเห็นเฉพาะเรื่องของตน; บันทึกภายใน, escalation และหมายเหตุมอบหมายถูกกรองที่ server
- ผู้แก้ไขยืนยันหรือปิดเรื่องแทนผู้แจ้งเองไม่ได้
- ไฟล์แนบ ticket ใช้การตรวจเดียวกับ Phase 4 (origin, ขนาด, เนื้อหา, SHA-256, บังคับดาวน์โหลด)
- URL ของบริการที่แสดงเป็นลิงก์รับเฉพาะ `http`/`https`
- ประวัติและระเบียนที่ปิดแล้วถูกป้องกันด้วย trigger; mutation บันทึก audit ใน transaction เดียวกัน
- ทุก database session ตั้งเป็น UTC

ข้อควรระวัง: `STAFF` ที่มอบด้วย scope `ALL` เห็น ticket ทั้งหมดรวมบันทึกภายใน

## Phase 6 — Implemented

- สิทธิ์ 8 รายการ; งบประมาณครอบคลุมเฉพาะ scope `ALL`/`DEPARTMENT`; รายการนอกการมองเห็นตอบ 404
- ยอดงบตรวจใต้ row lock และซ้ำอีกชั้นด้วย trigger/check constraint; สมุดรายการ append-only
- ตรวจรับภาระงานของตนเองไม่ได้ (service และ check constraint)
- ผลตรวจที่ตัดสินแล้ว บันทึกที่สิ้นสุด และหลักฐานของรายการที่ส่งแล้ว แก้ไม่ได้
- หลักฐานใช้การตรวจไฟล์เดียวกับ Phase 4 (origin, ขนาด, เนื้อหา, SHA-256, บังคับดาวน์โหลด)
- รายงานคำนวณจากบันทึกที่ผู้ดูมีสิทธิ์เห็นเท่านั้น ตัวกรองจาก URL ขยายขอบเขตไม่ได้

ข้อควรระวัง: ผู้ถือ `budget.plans.manage` สร้างแผน จัดสรร และเบิกจ่ายได้ด้วยคนเดียว
(บทบาทตั้งต้นไม่มีการแยกหน้าที่หรือขั้นอนุมัติการเบิกจ่าย)

## Phase 8 — Implemented

- API `/api/v1` รับเฉพาะ bearer token ไม่อ่าน cookie; เก็บเฉพาะ SHA-256; หมดอายุไม่เกิน 365 วัน;
  สิทธิ์ไม่เกินบัญชีเจ้าของ; ออกให้บัญชีที่มีสิทธิ์มากกว่าผู้ออกไม่ได้; rate limit ต่อโทเค็นและต่อ IP
- การแจ้งเตือนเข้าถึงได้เฉพาะเจ้าของ ข้อความไม่คัดลอกความคิดเห็น เหตุผล หรือบันทึกภายใน
- ลิงก์รีเซ็ตรหัสผ่านในคิวเข้ารหัส AES-256-GCM
- แก้ rate limit การล็อกอินที่ fail-open ขณะ Redis กำลังเชื่อมต่อ (known issue 17)
- จำกัดอัปโหลด 30 ครั้ง/10 นาที ต่อบัญชี
- log ของ error ที่ไม่มีผู้จัดการและของ Auth.js ไม่มี query string, header หรือข้อมูลจาก provider;
  log การรีเซ็ตรหัสผ่านใช้ hash แทนตัวอักษรต้นของอีเมล/ชื่อผู้ใช้
- override `effect` เป็น 3.22.1 (GHSA-7589-6fvf-x4pw ผ่าน `prisma`)
- เทสต์เชิงโครงสร้าง (`tests/unit/phase8/security-surface.test.ts`): Server Action และ
  Route Handler ทุกตัวตรวจสิทธิ์, route ที่ใช้ cookie และเขียนข้อมูลตรวจ origin,
  ไม่มี raw SQL จาก string หรือการฉีด HTML, client component ไม่แตะ secret

### ผลตรวจ (2026-11-30)

ขอบเขตที่ตรวจ: `pnpm audit` (ทั้งหมดและ production), การค้น secret ใน client bundle และ git,
Docker image, เทสต์ด้านบน, E2E ด้านสิทธิ์ header open redirect XSS และ token
**ไม่พบข้อค้นพบระดับ critical หรือ high ที่ยังเปิดอยู่ในขอบเขตนี้**
นี่เป็นการตรวจโดยผู้พัฒนาด้วยเครื่องมืออัตโนมัติและการ review โค้ด **ไม่ใช่ penetration test
โดยผู้ตรวจอิสระ** และไม่ได้รัน DAST scanner

## Known gaps

| Gap | ระดับที่ประเมิน | แผน |
|---|---|---|
| Google OAuth ยังไม่ทดสอบกับ Google จริง | ต้องตรวจก่อนเปิดใช้ | Phase 9 (staging) |
| CSP ยังใช้ `style-src 'unsafe-inline'` (Ant Design CSS-in-JS และ inline style) | ต่ำ | เปิดไว้ |
| ยังไม่มี Malware scan สำหรับไฟล์แนบ | กลาง | ตามผู้ให้บริการที่จะใช้ |
| ยังไม่มี quota พื้นที่เก็บไฟล์รวม | กลาง | ต้องกำหนดนโยบาย |
| ไฟล์ CSV ที่ผู้ใช้แนบไม่ได้ล้างสูตร | ต่ำ | เปิดไว้ |
| ไฟล์ที่ soft delete ยังอยู่ใน storage | ต่ำ | ต้องกำหนดนโยบาย |
| IP ของ rate limit เชื่อ `X-Forwarded-For` | ต้องตั้ง proxy ให้เขียนทับ | Phase 9 |
| rate limit fail-open เมื่อ Redis ล่ม (ยังมี account lockout) | ต่ำ | เปิดไว้ |
| โทเค็น API ไม่ถูกเพิกถอนเมื่อบังคับออกจากระบบ | กลาง | เพิกถอนโทเค็นหรือปิดบัญชี |
| build แบบ standalone ในเครื่องคัดลอก `.env` ไปไว้ใน `.next/standalone` (Docker image ไม่มี) | กลาง ถ้า deploy จากโฟลเดอร์ | deploy ด้วย Docker image เท่านั้น |
| ยังไม่มี Backup automation / restore test | ต้องมีก่อน go-live | Phase 9 |
| ยังไม่มี MFA และ per-user session list | ตามนโยบายมหาวิทยาลัย | พิจารณาภายหลัง |

## มาตรฐานที่ต้องยึด

### Authentication

- Argon2id สำหรับรหัสผ่าน (ห้ามใช้ bcrypt/plain)
- Rate limit + account lockout ทุกช่องทาง login
- Session cookie: `HttpOnly`, `Secure`, `SameSite=Lax`
- Google OAuth: ตรวจ `email_verified`, จำกัดโดเมน, ระวัง account takeover
  (link เฉพาะอีเมลที่ยืนยันแล้วและตรงกับผู้ใช้เดิม)

### Authorization

- ตรวจทุก request ที่ server — ไม่พึ่งการซ่อน UI
- Permission + Data Scope (ALL/DEPARTMENT/TEAM/SELF)
- Least privilege สำหรับ role เริ่มต้น
- SUPER_ADMIN ต้องมีสิทธิ์ครบและมีผู้ใช้ที่ active อย่างน้อยหนึ่งคนเสมอ

### File upload

- ตรวจ extension + MIME + magic bytes + ขนาด
- สุ่ม storage key, ไม่ใช้ชื่อไฟล์ผู้ใช้
- เก็บใน private bucket
- ดาวน์โหลดผ่าน authorized endpoint หรือ signed URL อายุสั้น
- ปฏิเสธ executable/archive ที่ไม่จำเป็น

### Database

- Parameterized query ผ่าน Prisma (ไม่มี raw SQL ที่รับ input ตรง)
- Least-privilege DB user ใน production
- Backup + restore test

### Dependencies

- Pin เวอร์ชัน, review ก่อนอัปเกรด major
- หลีกเลี่ยง package ที่ deprecated
- ตรวจ `pnpm audit` ตามรอบ (Phase 8)

## Incident readiness

- เก็บ log ที่ไม่มีความลับ
- มีขั้นตอน rotate `AUTH_SECRET` (ทำให้ session ทั้งหมดหมดอายุ) และ secret อื่น (Coolify)
- มี backup/PITR ก่อน perubahan schema สำคัญ
- Force sign-out ผู้ใช้รายบุคคลได้ผ่าน `session_version`
