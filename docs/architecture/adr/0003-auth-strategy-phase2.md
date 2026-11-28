# ADR-0003: กลยุทธ์ Authentication & Authorization (Phase 2)

- **Status:** Implemented (Phase 2, 2026-11-27)
- **Date:** 2026-11-27

## Context

ต้องรองรับทั้ง Google OAuth (Workspace) และ Credentials (username/password + Argon2id)
พร้อม RBAC/permission/data scope และการเชื่อมบัญชี Google กับผู้ใช้เดิมอย่างปลอดภัย

ข้อจำกัดที่ตรวจพบ:

- `next-auth` v5 ยังเป็น beta (`5.0.0-beta.32`) แต่เป็น Auth.js รุ่นที่รองรับ Next 16
- `@auth/prisma-adapter` ประกาศ peer รองรับ `@prisma/client` ถึง v6 เท่านั้น
- Credentials provider ของ Auth.js บังคับใช้ JWT session strategy (ไม่รองรับ database session)

## Decision

1. ใช้ **next-auth 5 (Auth.js)** + **JWT session strategy**
2. ไม่ใช้ `@auth/prisma-adapter`; จัดเก็บผู้ใช้/บัญชี OAuth ในตารางของระบบเอง
   (`users`, `auth_accounts`) ผ่าน Prisma 7
3. Google OAuth:
   - ตรวจ `email_verified`
   - จำกัดโดเมนด้วย `ALLOWED_EMAIL_DOMAINS`
   - allowlist/denylist ผู้ใช้ก่อนสร้างบัญชี
   - **Account linking:** เชื่อมได้เฉพาะเมื่ออีเมลตรงกับผู้ใช้ local ที่มีอยู่และยังไม่ผูกบัญชี
     (ไม่เชื่อมจากอีเมลที่ไม่ได้ยืนยัน)
4. Credentials:
   - Argon2id (`argon2` package)
   - rate limit (Redis) + account lockout
   - password reset token แบบใช้ครั้งเดียว/มีอายุ
5. Authorization:
   - ตาราง roles, permissions, role_permissions, user_roles
   - permission guard กลาง (`requirePermission`, `requireRole`)
   - data scope (ALL / DEPARTMENT / TEAM / SELF)
   - ตรวจที่ server ทุก Route Handler / Server Action
6. Route protection ผ่าน `src/proxy.ts` (Next 16) + ตรวจซ้ำใน layer service
7. Audit log และ login history ทุกครั้งที่เกี่ยวข้อง

## Consequences

- ต้องเขียน adapter/persistence เองบางส่วน (น้อยกว่า adapter เต็มรูปแบบ)
- JWT session เหมาะกับ multi-instance บน Coolify (ไม่ต้องแชร์ session store)
- การ revoke session ต้องมีกลไกเพิ่ม (session version / token rotation) — วางแผนใน Phase 2

## Alternatives considered

- **next-auth v4 (stable)** — ไม่รองรับ Next 16 อย่างเป็นทางการ
- **ใช้ @auth/prisma-adapter + Prisma 6** — ขัดกับ ADR-0002 และผูกกับ major เก่า
- **Database session strategy** — Credentials provider ไม่รองรับ

## Implementation notes (Phase 2)

- โค้ดหลัก: `src/lib/auth/{config,auth}.ts`, `src/proxy.ts`,
  `src/modules/identity/*` (auth-service, user-service, role-service,
  reset-password-service, session, permissions, roles)
- JWT claims: `sub`, `username`, `roles[]`, `permissions[]`, `scope`,
  `sessionVersion`, `mustChangePassword`
- Revocation: ทุก request ที่ guard จะอ่าน `users.session_version` จาก DB
  เทียบกับ claim; ถ้าไม่ตรงถือว่า session ถูกยกเลิก (401 / redirect login)
- Rate limit: Redis fixed window (fail-open พร้อม log) + DB account lockout
- Permission catalog มี 16 รายการ; seed สร้าง 8 บทบาทเริ่มต้น
- Proxy ตรวจ claim เพื่อ deny เร็ว (307/403) แต่ page/action/route ยังตรวจ DB ซ้ำ
- ยังไม่มี email delivery: reset token ถูกสร้างจริงและแสดงเฉพาะ non-production;
  ผู้ดูแลสามารถสร้างลิงก์ครั้งเดียวจากหน้า user detail

