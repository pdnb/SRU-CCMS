# ADR-0002: Prisma ORM 7 แบบ ESM + Driver Adapter

- **Status:** Accepted
- **Date:** 2026-11-27

## Context

Prisma ORM 7 เปลี่ยนสถาปัตยกรรมสำคัญ:

- แพ็กเกจเป็น ESM
- generator `prisma-client-js` ถูกแทนที่ด้วย `prisma-client` และ **ต้องระบุ `output`**
- ต้องใช้ **driver adapter** (เช่น `@prisma/adapter-pg`) แทน engine แบบ binary
- การตั้งค่า connection/migration ย้ายไป `prisma.config.ts`

โปรเจกต์เป็น greenfield จึงเลือกใช้ v7 ตั้งแต่ต้น

## Decision

1. ตั้ง `"type": "module"` ใน `package.json`
2. `prisma/schema.prisma`:
   ```prisma
   generator client {
     provider     = "prisma-client"
     output       = "../src/generated/prisma"
     moduleFormat = "esm"
   }
   datasource db { provider = "postgresql" }
   ```
3. `prisma.config.ts` โหลด `dotenv`, ระบุ schema/migrations/seed และ `datasource.url`
4. Runtime client สร้างผ่าน `PrismaPg` + `pg.Pool` ใน `src/lib/db/prisma.ts`
   พร้อม singleton สำหรับ hot reload
5. Import จาก `@/generated/prisma/client` (ไม่ใช่ `@prisma/client`)
6. ไม่ commit generated client (`src/generated/` อยู่ใน `.gitignore`)
   — สร้างด้วย `prisma generate` (และ `postinstall` ในอนาคต)
7. Migration ใช้ `prisma migrate dev` (dev) และ `prisma migrate deploy` (CI/prod)

## Consequences

- Bundle เล็กลงและไม่ต้องพึ่ง Rust engine
- ต้องมี adapter และ connection pool ของ `pg` (มี timeout default ต่างจาก v6)
- Generated client ต้องถูกสร้างก่อน typecheck/build — Dockerfile และ script จัดการแล้ว
- `@auth/prisma-adapter` ยังไม่รองรับ client v7 → ดู ADR-0003

## Alternatives considered

- **Prisma 6 (CJS, ไม่ต้อง adapter)** — เก่ากว่า, เสี่ยงต่อการอัปเกรดภายหลัง
- **Drizzle ORM** — ไม่ตรงกับ requirement ที่ระบุ Prisma
