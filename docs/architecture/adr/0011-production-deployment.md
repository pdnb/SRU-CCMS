# ADR-0011 — Production deployment (Phase 9)

สถานะ: เสนอ (รอยืนยันนโยบายท้ายเอกสาร) · วันที่: 2026-11-30

## บริบท

Phase 9 ต้องทำให้ระบบ deploy บน Coolify ได้ ข้อมูลรอดจากการสร้าง container ใหม่
worker ทำงานแยก สำรองแล้วกู้คืนได้จริง และ production ไม่มี secret หรือค่าสำหรับพัฒนา

ข้อเท็จจริงจากเอกสาร Coolify ที่มีผลต่อการออกแบบ
([Compose build pack](https://coolify.io/docs/applications/build-packs/docker-compose),
[Rollbacks](https://coolify.io/docs/applications/deployments/rollbacks)):

- ตัวแปร `${VAR:?}` ถูกบังคับให้กรอกก่อน deploy
- service ที่รันครั้งเดียวต้องมี `exclude_from_hc: true` และ `restart: "no"`
- ไม่ควรเปิด `ports:` ให้กำหนดโดเมนกับ service และพอร์ตภายในผ่าน proxy ของ Coolify
- ปุ่ม rollback อธิบายไว้สำหรับ application image; เอกสาร**ไม่ยืนยัน**ว่าใช้กับ Compose
  build pack และ rollback ไม่ย้อน migration หรือข้อมูล

## การตัดสินใจ

1. **Compose build pack หนึ่งไฟล์** (`docker/docker-compose.prod.yml`): `db`, `redis`,
   `release`, `web`, `worker`, `backup` ฐานข้อมูลและ Redis ไม่เปิดพอร์ต
2. **`release` เป็น one-shot** รันตามลำดับ preflight → `migrate deploy` → seed → ตั้งสิทธิ์บัญชี
   ฐานข้อมูลของแอป `web` และ `worker` เริ่มได้เมื่อ `release` สำเร็จเท่านั้น
3. **บัญชีฐานข้อมูลสองระดับ**: เจ้าของ (release, backup) และ `ccms_app`
   (web, worker; DML เท่านั้น — `TRUNCATE`, `ALTER`, ปิด trigger ไม่ได้) ปิด known issue 19
4. **Seed ต้องรันซ้ำได้โดยไม่ทับการตั้งค่าของผู้ดูแล** สิทธิ์เริ่มต้นเพิ่มเฉพาะบทบาทใหม่
   หรือ permission ใหม่ (`SUPER_ADMIN` ได้ครบเสมอ) ค่า `system_settings` ที่มีแล้วไม่ถูกเขียนทับ
   และไม่สร้างผู้ดูแลเพิ่มเมื่อมีผู้ถือ `SUPER_ADMIN` อยู่แล้ว
5. **Preflight แบบ fail-closed**: web, worker, release และ backup ปฏิเสธการเริ่มเมื่อ
   `NODE_ENV=production` แล้วพบ secret อ่อน/ตัวอย่าง, `APP_URL` ที่ไม่ใช่ HTTPS,
   log ระดับ debug, ตัวเลือก debug หรือ storage ที่ไม่ได้กำหนด ผ่อนได้ด้วย
   `PREFLIGHT_MODE=warn` ซึ่ง compose ของ production กำหนดตายตัวเป็น `enforce`
6. **Object storage**: ค่าแนะนำคือ S3-compatible ภายนอก (bucket แบบ private)
   รองรับ disk บน volume สำหรับเครื่องเดียว compose ไม่ฝัง object storage server
7. **Backup เป็น service แยก** บน image PostgreSQL เวอร์ชันเดียวกับฐาน:
   dump จาก snapshot เดียวกับที่นับแถว, ตามด้วยไฟล์แนบ (คัดลอกหลัง dump ได้เพราะ key
   ของไฟล์เขียนครั้งเดียวและไม่ถูกลบ), checksum, เข้ารหัสด้วย `age`, คัดลอกนอกเครื่องด้วย `rclone`
8. **Restore ต้องพิสูจน์ได้**: script กู้คืนเฉพาะปลายทางว่าง และมีงานตรวจที่กู้ลงฐานชั่วคราว
   เทียบจำนวนแถวและ SHA-256 ของไฟล์แนบ รันอัตโนมัติตามรอบ
9. **Monitoring**: `GET /api/health` คงเดิม (readiness สำหรับ container) และเพิ่ม
   `GET /api/ops/status` ยืนยันด้วย `MONITORING_TOKEN` ตรวจ database, Redis, storage,
   worker, คิวอีเมล และอายุ backup ตอบ 503 เมื่อมี alert ระดับ critical
   storage ไม่อยู่ใน healthcheck ของ container เพื่อไม่ให้ผู้ให้บริการ storage ล่มแล้ว
   web ถูกรีสตาร์ตวน
10. **Rollback** ใช้ tag ของ image (`APP_VERSION`) หรือ redeploy commit ก่อนหน้า
    migration เป็น forward-only ถ้า schema เข้ากันไม่ได้ต้อง restore
11. **การซ้อม deploy อัตโนมัติ** (`pnpm test:deploy`) ใช้ compose ของ production จริง
    หลัง Traefik แบบ HTTPS (proxy ชนิดเดียวกับ Coolify) ด้วย secret สุ่มและ volume ชั่วคราว

## ขอบเขตที่การซ้อมแทนไม่ได้

การซ้อมไม่ใช่การ deploy บน Coolify: ไม่ได้ทดสอบ UI/พฤติกรรมของ Coolify, โดเมนจริง,
Let's Encrypt, S3 ของผู้ให้บริการจริง, SMTP ของมหาวิทยาลัย หรือ Google OAuth
เกณฑ์ "deploy บน Coolify สำเร็จ" ต้องตรวจบนเครื่องจริงตาม runbook

## ทางเลือกที่ไม่ใช้

- **Coolify resource แยกทีละตัว** (managed PostgreSQL/Redis): ใช้ได้ แต่ลำดับ release,
  บัญชีฐานข้อมูล และ backup ของไฟล์จะอยู่ใน UI ซึ่ง review และซ้อมในเครื่องไม่ได้
- **ฝัง MinIO ใน compose**: เพิ่ม stateful service ที่ต้องดูแลและสำรองเอง
- **Prometheus/Grafana**: เกินความจำเป็นของเครื่องเดียว endpoint สถานะใช้กับ uptime
  monitor ใดก็ได้

## นโยบายที่ต้องยืนยัน

1. สำรองทุกวัน 01:00 น. เก็บในเครื่อง 14 วัน (RPO 24 ชั่วโมง)
2. อายุ backup เกิน 26 ชั่วโมง = alert critical; ทดสอบ restore อัตโนมัติสัปดาห์ละครั้ง
3. การลบ backup นอกเครื่องใช้ lifecycle ของ bucket (บัญชีที่ใช้สำรองไม่ควรมีสิทธิ์ลบ)
4. งานอีเมลค้างเกิน 15 นาที หรือมีรายการ `FAILED` = alert ระดับ warning
