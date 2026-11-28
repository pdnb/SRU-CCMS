# ADR-0004: Ant Design 6 บน App Router (SSR + Theme)

- **Status:** Accepted
- **Date:** 2026-11-27

## Context

Ant Design ใช้ CSS-in-JS ซึ่งต้องจัดการ style ตอน SSR เพื่อป้องกัน FOUC
และต้องกำหนดธีมของระบบ (ธีม default ของ Ant Design, ฟอนต์ Anuphan)
พร้อม locale ไทย

## Decision

1. ใช้ `@ant-design/nextjs-registry` ครอบใน root layout:
   ```tsx
   <AntdRegistry>
     <AntdProviders>{children}</AntdProviders>
   </AntdRegistry>
   ```
2. `AntdProviders` เป็น client component ที่ให้:
   - `ConfigProvider` + `locale={thTH}` + theme tokens จาก `src/config/theme.ts`
   - AntD `App` เพื่อให้ใช้ `App.useApp()` แทน static `message`/`modal`
3. Theme tokens กลาง:
   - ใช้ค่า default ของ Ant Design (สี, radius, ขนาด control, component tokens)
   - กำหนดทับเฉพาะ `fontFamily` เป็น Anuphan
   - CSS ที่เขียนเองใช้สีตรงกับค่า default ผ่านตัวแปร `--app-*` ใน `globals.css`
   - `cssVar: {}` เปิด CSS variables
4. ฟอนต์ self-host ด้วย `@fontsource/anuphan` (400/500/600/700)
   นำเข้าใน root layout — ไม่เรียก Google Fonts ตอน build/runtime
5. ใช้ CSS Modules สำหรับ layout ที่ต้องการรายละเอียดเฉพาะ
   และหลีกเลี่ยง inline style ที่กระจัดกระจาย
6. ไม่ใช้ `message`/`notification` แบบ static — ใช้ hook จาก `App`

## Consequences

- SSR style ถูก extract มากับ HTML ลด FOUC
- CSP ยังต้องอนุญาต `style-src 'unsafe-inline'` (และ `script-src` สำหรับ bootstrap)
  จนกว่าจะทำ nonce-based CSP
- ฟอนต์ถูก include ใน build (น้ำหนักไฟล์เพิ่มขึ้นเล็กน้อย)

## Alternatives considered

- **Custom design system** — เกินขอบเขตและช้ากว่า
- **Tailwind + AntD** — ซ้ำซ้อนและเพิ่มความซับซ้อนเรื่อง style precedence
- **next/font/google** — ต้องพึ่งเครือข่ายตอน build และเสี่ยง build ไม่ผ่าน
