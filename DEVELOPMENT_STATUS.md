# DEVELOPMENT_STATUS — SRU-CCMS

อัปเดตล่าสุด: 2026-11-28 (Asia/Bangkok) · เวอร์ชัน 0.5.0

## สรุป

| Phase | สถานะ |
|---|---|
| Phase 1 — Foundation & Architecture | ✅ เสร็จสิ้น (พบและแก้บั๊ก timezone ใน Phase 5 ดูด้านล่าง) |
| Phase 2 — Authentication & Authorization | ✅ เสร็จสิ้น · Google OAuth ยังไม่ทดสอบกับ Google จริง |
| Phase 3 — Organization & Core Management | ✅ เสร็จสิ้น (นโยบายใน ADR-0005 ยังไม่ได้รับการยืนยันรายข้อ) |
| Phase 4 — Work Management | ✅ เสร็จสิ้น (มีคำสั่งให้เริ่ม Phase 5; นโยบายใน ADR-0006 ยังไม่ได้รับการยืนยันรายข้อ) |
| **Phase 5 — IT Service & Asset Management** | ✅ **ผ่าน Acceptance Criteria — รอตรวจรับ** (มีข้อจำกัดด้านล่าง) |
| Phase 6–9 | ⏸ ยังไม่เริ่ม |

## ผลตรวจ Phase ก่อนหน้า (ก่อนเริ่ม Phase 5)

| การตรวจสอบ | ผล |
|---|---|
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` | ✅ |
| `pnpm test` | ✅ 669 ผ่าน, ข้าม 2 (S3) รวม 671 |
| `pnpm db:status` | ✅ up to date |

ระหว่าง browser acceptance ของ Phase 5 พบข้อบกพร่องจาก Phase 1 ที่ชุดตรวจข้างต้นจับไม่ได้
(ดู "บั๊ก timezone")

## Phase 5 — Acceptance Criteria

เทสต์อยู่ใน `tests/integration/service/`

| เกณฑ์ | ผล | หลักฐาน |
|---|---|---|
| Tickets can be tracked end-to-end | ✅ | `helpdesk.test.ts`, `action-authorization.test.ts` (แจ้ง → มอบหมาย → ทำ → พัก → ยกระดับ → แก้ไข → ผู้แจ้งตีกลับ → แก้ใหม่ → ยืนยันพร้อมคะแนน), ประวัติระบุผู้ทำและเวลา, SLA · browser |
| Assets have unique identifiers | ✅ | `assets.test.ts`: รหัส `AST-<พ.ศ.>-NNNNNN` ไม่ซ้ำเมื่อสร้างพร้อมกัน 8 รายการ, ฐานข้อมูลห้ามแก้รหัส, หมายเลขครุภัณฑ์และ (ผู้ผลิต, serial) ไม่ซ้ำ · browser |
| Transfers and maintenance are traceable | ✅ | สายการถือครองต่อเนื่องแม้โอนพร้อมกัน, หน่วยงาน/สถานที่/ผู้ถือครองเปลี่ยนผ่านการโอนเท่านั้น, ประวัติสถานะ, รายการซ่อมที่ปิดแล้วแก้/ลบไม่ได้, ประวัติ append-only ด้วย trigger · browser |
| Infrastructure incidents are recorded | ✅ | `infrastructure.test.ts`: เลขที่ `INC-…`, ลำดับเหตุการณ์, ตรวจเวลา, ปิดต้องมีสาเหตุที่แท้จริง, ปิดแล้วแก้ไม่ได้, แสดงในประวัติระบบ · browser |

## Phase 5 — Deliverables

| Task | สิ่งที่ส่งมอบ |
|---|---|
| Helpdesk | แจ้งเรื่อง, หมวดหมู่กำหนดหน่วยผู้รับ, 4 ระดับความสำคัญ, ไฟล์แนบ, ความคิดเห็นสาธารณะ/ภายใน, สรุปตัวเลขและความพึงพอใจ |
| Ticket workflow | 7 สถานะ, มอบหมายพร้อมประวัติ, escalation ระดับ 1–3 (สั่งด้วยคน), จัดประเภทใหม่, ยืนยันโดยผู้แจ้ง, ปิดแทนโดยผู้จัดการ, เลขที่ `TKT-<พ.ศ.>-NNNNNN` |
| SLA | นโยบายต่อความสำคัญ/หมวด, หยุดนาฬิกาขณะรอ, กันการล้างประวัติการเกินกำหนด, กรอง "เกินกำหนด" |
| Asset registry | ทะเบียน, หมวดหมู่, สถานที่, สถานะ, ราคา `NUMERIC(14,2)`, ประกัน, หน้ารายงาน |
| Asset transfers | โอนหน่วยงาน/สถานที่/ผู้ถือครอง พร้อมเหตุผลและผู้ทำ |
| Maintenance history | เปิด/ปิด/ยกเลิก, นำออกจากใช้งาน, ค่าใช้จ่าย, ผูกกับ ticket |
| Laboratory management | ทะเบียนห้อง, ผู้ดูแล, ตรวจห้อง, บันทึกการใช้ (กันเวลาซ้อน), ประวัติซ่อมของห้อง |
| Device inventory | ติดตั้ง/ถอดเครื่องจากทะเบียนทรัพย์สิน พร้อมตำแหน่งและประวัติ |
| Infrastructure registry | Server, อุปกรณ์เครือข่าย, Wi-Fi, วงจร, บริการ, เครือข่ายย่อย + IPAM, incident, บันทึกบำรุงรักษา |

หน้าจอใหม่ 21 หน้า · รายการ ticket, ทรัพย์สิน, ห้อง, ระบบ และ incident มีค้นหา กรอง เรียง
แบ่งหน้าฝั่ง server

แผนและการตัดสินใจ: [ADR-0007](docs/architecture/adr/0007-it-service-asset-management.md)
(เขียนก่อนลงโค้ด)

## การเปลี่ยนแปลงฐานข้อมูล

| Migration | เนื้อหา |
|---|---|
| `20261128010000_phase5_it_service` | 24 ตาราง, 13 enum, index และ FK |
| `20261128010100_phase5_it_service_integrity` | check constraints, partial unique indexes, exclusion constraints (เวลาใช้ห้อง, CIDR ซ้อน), trigger กันแก้/ลบประวัติและระเบียนที่ปิดแล้ว |

- ครบตารางตาม Master Prompt ของ domain Service, Asset, Laboratory, Infrastructure
- ไม่มีคำสั่งแก้หรือลบข้อมูลของตารางเดิม
- Seed: permissions เพิ่ม 17 (รวม 67) และ SLA ตั้งต้น 4 นโยบาย (สร้างเมื่อยังไม่มี)
- **ฐานข้อมูล development (`sru_ccms_dev`) ถูก apply migration และรัน seed แล้ว**
  (role-permission เพิ่ม 84 แถว, SLA 4 แถว; จำนวนผู้ใช้ audit และ login history คงเดิม)
- ERD: [docs/database/erd.md](docs/database/erd.md)

## การเปลี่ยนแปลง API

- Route Handler ใหม่: `POST /api/tickets/{ticketId}/attachments`,
  `GET /api/ticket-attachments/{attachmentId}`
- Server Actions ใหม่ 46 ตัว
- รายละเอียด: [docs/api/phase5-it-service.md](docs/api/phase5-it-service.md)

## ไฟล์หลักที่สร้างหรือแก้ไข

repository ยังไม่มี commit จึงใช้ `git diff` แยกการเปลี่ยนแปลงไม่ได้

**ใหม่**

- `src/modules/{helpdesk,asset-management,laboratory,infrastructure,service-shared}/`
- `src/app/(dashboard)/{helpdesk,assets,laboratories,infrastructure}/`
- `src/app/api/tickets/`, `src/app/api/ticket-attachments/`
- `src/components/common/{DataTable,RecordList,FileUploadForm,MaintenanceClosure}.tsx`
- `src/lib/db/adapter.ts`, `src/lib/http/download.ts`
- `tests/unit/service/` (5), `tests/integration/service/` (7), `tests/integration/db/` (1),
  `tests/integration/helpers/service.ts`

**แก้ไข**

- `prisma/schema.prisma`, `prisma/seed.ts`
- permissions, roles, navigation, route permissions, `proxy.ts`, page guard
- `src/lib/db/prisma.ts` (timezone)
- ของ Phase 4 ที่ย้ายมาใช้ร่วมกัน: `fields.tsx` และ `work.module.css` →
  `components/common/{fields.tsx,records.module.css}`; ฟอร์มอัปโหลดเป็น `FileUploadForm`;
  ตัวอ่าน multipart และการตอบดาวน์โหลดอยู่ใน `lib/http` (เทสต์เดิมผ่านโดยไม่ต้องแก้)
- เทสต์เดิมที่ปรับตามพฤติกรรมใหม่: navigation, route permissions, health (เลขเวอร์ชัน),
  helper ล้างฐานข้อมูลทดสอบ
- เวอร์ชัน 0.5.0 และเอกสาร
- ไม่มี dependency ใหม่

## ผลการตรวจสอบ (โค้ดสุดท้าย)

| การตรวจสอบ | ผล |
|---|---|
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` | ✅ |
| `pnpm test` บน PostgreSQL ในเครื่อง (session ตั้งต้น Asia/Bangkok) | ✅ 1,094 ผ่าน, ข้าม 2 (S3), สองรอบติดกัน |
| `pnpm test` บน PostgreSQL 18 ใน Docker (UTC) + S3-compatible (versitygw) | ✅ 67 ไฟล์ / **1,096 เทสต์ ผ่านทั้งหมด** |
| `pnpm build` | ✅ |
| Migration บนฐานข้อมูลเปล่า, seed ซ้ำ | ✅ seed ซ้ำไม่เพิ่ม role-permission/master data/workflow/SLA |
| `prisma migrate diff --exit-code` (ฐานเปล่าและ dev) | ✅ ไม่มี drift |
| Browser acceptance: standalone (Node 26, Windows) + driver `local` | ✅ **20/20** |
| Browser acceptance: Docker `runner` (Node 24, Linux, non-root) + PostgreSQL 18 + Redis 8 + S3 | ✅ **20/20** |
| Docker target `migrate` บนฐานข้อมูลเปล่า, `/api/health` ใน container | ✅ |
| log ระดับ warn ขึ้นไปในรอบ browser สุดท้ายทั้งสองแบบ | ✅ ไม่มี |
| `AUTH_SECRET` / connection string ใน client bundle | ✅ ไม่พบ |
| Mutation check ตัวป้องกันสำคัญ 23 จุด | ✅ จับได้ครบ (นับเฉพาะกรณีมีเทสต์ fail จริง) |

console error ที่เหลือใน browser run: `ERR_SSL_PROTOCOL_ERROR` 2 รายการบน `/dashboard`
ของผู้ใช้ที่ไม่มีสิทธิ์ดูสถานะระบบ ตรงกับอาการที่วิเคราะห์ไว้ใน Phase 4
(CSP `upgrade-insecure-requests` ขณะทดสอบผ่าน HTTP ร่วมกับข้อ 14 ด้านล่าง)

ภาพหน้าจอหน้ารายการ/รายละเอียด ticket, รายละเอียดทรัพย์สิน และความกว้างมือถือ
ตรวจด้วยสายตาแล้ว

### วิธีการเขียนเทสต์

- กติกา pure, สิทธิ์, เมนู/เส้นทาง, service ของ Asset/Laboratory/Infrastructure,
  Server Action, Route Handler และบั๊กที่พบ: เขียนเทสต์ก่อนและรันเห็น fail ก่อนเขียนโค้ด
  (การ fail ครั้งแรกของชุด service และ action คือ "ยังไม่มีโมดูล")
- **ข้อยกเว้น:** `helpdesk.test.ts` เขียนก่อนโค้ดแต่ไม่ได้รันให้เห็น fail ก่อน และ
  `cross-scope.test.ts` เขียนหลังโค้ดเพื่ออุดช่องว่าง ทั้งสองชุดยืนยันด้วย mutation check
- หน้า UI ไม่ได้ทำแบบ TDD ตรวจด้วย typecheck, build และ browser acceptance
- เทสต์ Server Action/Route Handler จำลองเฉพาะ `auth()`, `next/headers`,
  `next/cache`, `next/navigation`
- สคริปต์ browser acceptance และ mutation check อยู่ใน scratchpad ชั่วคราว
  **ยังไม่อยู่ใน repository** (Playwright เป็นงาน Phase 8)

### ข้อบกพร่องที่พบและแก้ระหว่างพัฒนา

| ข้อบกพร่อง | พบจาก | การแก้ |
|---|---|---|
| ผู้มี scope `ALL` มองไม่เห็น incident ในรายการ (Prisma ตัด `{}` ใน `OR`) | integration test | คืนตัวกรองว่างโดยตรงเมื่อไม่จำกัด |
| รูปแบบเดียวกันทำให้รายการครุภัณฑ์ในฟอร์มแจ้งเรื่องขาด | ทบทวนโค้ด + เทสต์ที่เห็น fail | เหมือนข้างต้น |
| เวลาถูกเก็บคลาดในฐานข้อมูล | browser run แล้วตรวจแถวในฐานข้อมูล | ดูด้านล่าง |

### บั๊ก timezone (จาก Phase 1, แก้แล้ว)

`@prisma/adapter-pg` ส่งเวลาโดยไม่ใส่ offset และสมมติว่าคำตอบเป็น UTC
เมื่อ PostgreSQL มีค่าตั้งต้นเป็น `Asia/Bangkok` ทุก `timestamptz` ที่แอปเขียนจึง
**ถูกเก็บช้าไป 7 ชั่วโมง** ขณะที่หน้าจอดูถูกต้องเพราะตอนอ่านคลาดกลับเท่ากัน
ผิดข้อกำหนด "Store timestamps in UTC"

- แก้: ทุก connection ของแอปและ seed ตั้ง session เป็น UTC (`src/lib/db/adapter.ts`)
- เทสต์: `tests/integration/db/timezone.test.ts` (เห็น fail ก่อนแก้)
  เทสต์นี้จับการถดถอยได้เฉพาะเมื่อ server ฐานข้อมูลไม่ได้ตั้งเป็น UTC
- **ข้อมูลเดิมไม่ได้ถูกแก้:** แถวที่แอปเขียนก่อนหน้านี้บนฐานที่ไม่ใช่ UTC
  (รวมถึงผู้ใช้ audit log และ login history ใน `sru_ccms_dev`) ยังคลาดอยู่ และจากนี้
  จะแสดงเวลา **ช้ากว่าจริง 7 ชั่วโมง** ค่าชนิด `DATE` ไม่กระทบ
- ฐานข้อมูลที่ตั้งเป็น UTC อยู่แล้ว (ค่าตั้งต้นของ image `postgres` ใน Docker)
  ไม่ได้รับผลกระทบ ยังไม่เคย deploy production
- หากต้องเก็บข้อมูลเดิมไว้ ต้องแยกคอลัมน์ที่แอปเขียนออกจากคอลัมน์ที่ฐานข้อมูล
  เติมเองก่อนปรับค่า สำหรับฐาน development แนะนำให้ reset (**ยังไม่ได้ทำ รอการตัดสินใจ**)

## ข้อควรพิจารณาด้านความปลอดภัย

### ต้องตัดสินใจก่อนใช้งานจริง

1. **ขอบเขตของบทบาท `STAFF`**: หน้ากำหนดบทบาทตั้งต้นที่ `ALL` และ Phase 5 ให้ STAFF มี
   `helpdesk.tickets.read` และ `assets.registry.read` ถ้ามอบด้วย `ALL` เจ้าหน้าที่ทุกคน
   จะเห็น ticket ทุกเรื่องรวมบันทึกภายใน และทรัพย์สินทั้งหมด
   ควรเลือก `SELF`/`TEAM`/`DEPARTMENT` ตามนโยบาย
2. scope `TEAM`/`SELF` เห็นทรัพย์สิน ห้อง และระบบ **เฉพาะที่ตนรับผิดชอบเอง**
   เพราะข้อมูลกลุ่มนี้ไม่ผูกกับทีม และไม่เห็นเครือข่าย/IP
3. ค่า SLA ที่ seed (เร่งด่วน 30 นาที/4 ชม., สูง 1/8 ชม., ปกติ 4 ชม./3 วัน,
   ต่ำ 8 ชม./7 วัน) **เป็นค่าตัวอย่าง** ต้องยืนยัน และนับแบบ 24×7
4. ผู้จัดการ ticket ย้ายเรื่องไปหน่วยอื่นได้โดยมีสิทธิ์เฉพาะต้นทาง
   (ต่างจากการโอนทรัพย์สินที่ต้องมีสิทธิ์ทั้งสองฝั่ง) ผู้รับผิดชอบเดิมยังคงอยู่
5. ผู้จัดการปิดเรื่องแทนผู้แจ้งได้พร้อมเหตุผล (ต้องไม่ใช่ผู้แก้ไข) ไม่มีคะแนนความพึงพอใจ
6. ผู้แจ้งเห็นชื่อผู้รับผิดชอบ วิธีแก้ไข ไฟล์แนบทั้งหมด และเหตุผลที่บันทึกกับการเปลี่ยนสถานะ
   (เช่น สาเหตุที่รอ) แต่ไม่เห็นบันทึกภายใน escalation และหมายเหตุการมอบหมาย
7. นโยบายใน ADR-0007 ทั้งหมดรอการยืนยันตอนตรวจรับ

### ข้ออื่น

- การรัน seed จะเติม permission ตั้งต้นของบทบาทระบบกลับเข้าไป แม้ผู้ดูแลเคยถอดออก
  (พฤติกรรมเดิมของ seed)
- API ไฟล์แนบของ ticket ตรวจสิทธิ์ใน Route Handler; proxy ตรวจเพียงการเข้าสู่ระบบ
- รายชื่อบุคลากรที่ปฏิบัติงานแสดงในตัวเลือกของผู้มีสิทธิ์จัดการ
- ยังไม่มี malware scan, rate limit ของการอัปโหลด หรือ quota พื้นที่รวม
- trigger ไม่กัน `TRUNCATE` บัญชีฐานข้อมูลของแอปใน production ไม่ควรมีสิทธิ์นี้ (Phase 9)
- โมดูลองค์กร (Phase 2–3) ยังใช้ scope กว้างที่สุดข้ามบทบาท
  ส่วน Phase 4–5 คิดแยกตาม permission

## Known issues / limitations

### Phase 5

1. หน้ารายละเอียด **ทรัพย์สิน ห้อง ระบบ และเครือข่าย ยังไม่มีความคิดเห็นและไฟล์แนบ**
   (UI standard §6) มีเฉพาะ ticket; incident มีบันทึกความคืบหน้าแต่ไม่มีไฟล์แนบ
2. ยังไม่มี **Export** และการตั้งค่าคอลัมน์ (แผน Phase 7); รายงานทรัพย์สินดูบนหน้าจอเท่านั้น
3. **ยังไม่มี escalation อัตโนมัติและการแจ้งเตือน** (ต้องใช้ worker ใน Phase 8)
4. SLA ไม่รู้จักเวลาราชการและวันหยุด
5. แผนบำรุงรักษาเชิงป้องกันตามรอบ (M10) ยังไม่มี มีเพียงการบันทึกงาน (แผน Phase 7)
6. หลังย้าย ticket ออกนอกขอบเขตของตน หน้านั้นจะแสดงว่าไม่พบข้อมูล
7. ยกเลิกงานซ่อมจะคืนสถานะก่อนซ่อม แม้ระหว่างนั้นมีการเปลี่ยนผู้ถือครอง
8. ตัวเลือกในฟอร์มจำกัดจำนวน (ครุภัณฑ์/ระบบ 500, ticket 200) และยังค้นหาในตัวเลือกไม่ได้;
   ประวัติบางส่วนแสดง 50 รายการล่าสุด (IP ต่อเครือข่าย 1,000); รายการเครือข่ายย่อยไม่แบ่งหน้า
9. ยังไม่ได้ทดสอบกับข้อมูลปริมาณมาก (Phase 8)
10. ฟอร์มที่หมดสิทธิ์ใช้หลังทำสำเร็จ (เช่น ปิด incident) หายไปพร้อมข้อความยืนยัน
    ผู้ใช้เห็นผลจากสถานะใหม่บนหน้า

### คงค้างจาก Phase ก่อนหน้า (ไม่ได้แก้ อยู่นอกขอบเขต Phase 5)

11. **Rate limit การล็อกอินครั้งแรกหลังเริ่ม server อาจถูกข้าม (fail-open)** จาก
    `lazyConnect` + `enableOfflineQueue: false` account lockout ในฐานข้อมูลยังทำงาน
    **แนะนำให้แก้ก่อน production**
12. `SubmitButton` และ `ConfirmActionForm` ยังใช้ `loading` ของ Ant Design (ยังไม่ได้ทดสอบ)
13. หน้าแผน/โครงการไม่มีความคิดเห็นและไฟล์แนบ; ไม่มีปฏิทินงาน; คิวรอตรวจโหลดทั้งหมด;
    ระบบไม่ตรวจตอนส่งงานว่ามีผู้อนุมัติที่เข้าเกณฑ์
14. แดชบอร์ดหลักแสดงปุ่มสถานะระบบแก่ผู้ที่ไม่มีสิทธิ์
15. หน้า list ของ Phase 2 ยังไม่มีการเรียงลำดับ; ข้อมูลหลัก `PERSONNEL_TYPE`,
    `DEPARTMENT_TYPE` ยังไม่มีฟิลด์ที่อ้างใช้
16. S3 ยังไม่ทดสอบกับผู้ให้บริการที่จะใช้จริง; driver `local` ยังไม่ทดสอบใน container;
    `/api/health` ยังไม่ตรวจ storage
17. Google OAuth ยังไม่ทดสอบ round-trip จริง; ยังไม่มี email delivery; CSP ยังใช้
    `style-src 'unsafe-inline'`
18. Docker service `app` (target `dev`) ยังไม่ได้ทดสอบ; ยังไม่ได้ deploy บน Coolify;
    Node ในเครื่องพัฒนา (26) ต่างจาก image (24 LTS)

## งานที่เหลือ

- รอตรวจรับ Phase 5, ยืนยันนโยบายด้านความปลอดภัย และตัดสินใจเรื่องข้อมูลเดิมในฐาน development
- Phase 6 (Project, Budget & Workload) — **ยังไม่เริ่ม**
