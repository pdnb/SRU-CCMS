# ADR-0001: Stack และการเลือกเวอร์ชัน

- **Status:** Accepted
- **Date:** 2026-11-27
- **Deciders:** Architecture team

## Context

ต้องเลือกเวอร์ชันที่ stable, เข้ากันได้ และรองรับการพัฒนา 9 Phase ในระยะยาว
โดยมีความเสี่ยงจาก major version ใหม่ที่ ecosystem ยังตามไม่ทัน

## Decision

เลือกเวอร์ชันต่อไปนี้ (pin แบบ exact):

| Package | Version | เหตุผล |
|---|---|---|
| next | 16.4.6 | stable ล่าสุด, Turbopack default, `proxy.ts` แทน middleware |
| react / react-dom | 19.3.1 | คู่กับ Next 16 |
| typescript | 5.9.3 | `typescript-eslint` รองรับ `<6.1`; TS 7.0.2 เป็น native compiler ใหม่ที่ ecosystem ยังไม่นิ่ง |
| antd / @ant-design/icons | 6.7.2 / 6.3.4 | AntD v6 stable |
| @ant-design/nextjs-registry | 1.3.0 | SSR style extraction สำหรับ App Router |
| prisma / @prisma/client / @prisma/adapter-pg | 7.10.1 | stable ล่าสุด; v8 ยังเป็น RC |
| pg | 8.23.1 | driver adapter |
| zod | 4.6.7 | validation กลาง |
| ioredis | 6.1.0 | Redis client |
| pino | 10.4.0 | structured logging |
| dayjs | 1.11.23 | จัดการเวลา/timezone (สอดคล้อง AntD) |
| @fontsource/anuphan | 5.3.0 | ฟอนต์ไทย self-host |
| eslint | 9.39.5 | ไม่ใช้ 10 จนกว่า plugin ecosystem จะประกาศรองรับ |
| prettier | 3.10.1 | format |
| vitest | 5.1.2 | unit/component tests |
| typescript-eslint (ผ่าน config-next) | 8.74.x | รองรับ TS 5.9 |

Node: พัฒนาบน Node 26, Docker image ใช้ `node:24-alpine` (LTS)
กำหนด `engines: ">=24 <27"`

## Consequences

- ได้ stability และลดความเสี่ยง breaking change
- ต้องติดตาม Prisma 8 และ Next major ถัดไปก่อนอัปเกรด
- TypeScript 7 ยังไม่ใช้直到 tooling รองรับเต็มที่

## Alternatives considered

- **Prisma 8 RC** — ยังไม่ stable, ไม่เหมาะ production
- **TypeScript 7.0.2** — ใหม่เกินไปสำหรับ typescript-eslint
- **ESLint 10** — ยังไม่ได้รับการยืนยันจาก plugin ที่ใช้
- **create-next-app** — เลี่ยงเพราะเพิ่ม Tailwind/เวอร์ชันไม่ pin
