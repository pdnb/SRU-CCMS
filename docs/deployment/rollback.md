# Rollback

## ข้อจำกัดที่ต้องรู้

- migration เป็น **forward-only** การ rollback โค้ดไม่ย้อน schema หรือข้อมูล
- [เอกสาร Rollbacks ของ Coolify](https://coolify.io/docs/applications/deployments/rollbacks)
  อธิบายการใช้ image เก่าที่เก็บไว้ แต่**ไม่ยืนยัน**ว่าใช้กับ Docker Compose build pack
  จึงไม่ควรพึ่งปุ่มนั้นจนกว่าจะทดลองบนเครื่องจริง

## ก่อน deploy ทุกครั้ง

1. รัน `/opt/backup/backup.sh` และจดชื่อชุด
2. จด commit และ `APP_VERSION` ที่ใช้อยู่
3. อ่าน migration ของเวอร์ชันใหม่ว่าเวอร์ชันเก่าทำงานกับ schema ใหม่ได้หรือไม่
   (กติกา expand → migrate → contract ใน [migration strategy](../database/migration-strategy.md))

## เลือกวิธี

| สถานการณ์ | วิธี |
|---|---|
| `release` ล้มเหลว | เวอร์ชันใหม่ไม่เริ่ม ตรวจ log ของ `release` และ `prisma migrate status` ก่อนทำอย่างอื่น แล้ว deploy commit เดิม |
| โค้ดมีปัญหา แต่ schema เข้ากันได้ | ก) หรือ ข) |
| schema หรือข้อมูลเข้ากันไม่ได้ | ค) |

### ก) Redeploy commit ก่อนหน้า

ตั้ง branch/commit เป็นของเวอร์ชันก่อน (หรือ `git revert` แล้ว push) ตั้ง `APP_VERSION`
ให้ตรง แล้ว Deploy `release` ของเวอร์ชันเก่าจะรันด้วย และ `migrate deploy` ไม่ย้อน migration

> **ข้อยกเว้น 0.9.0 → 0.8.0:** commit ของ 0.8.0 ยังไม่มี `docker-compose.prod.yml`
> และ release job จึงใช้ ก) ย้อนไป 0.8.0 ไม่ได้

### ข) สลับ image tag (เมื่อ image เก่ายังอยู่บนเซิร์ฟเวอร์)

ต้องตั้ง `APP_VERSION` ไม่ซ้ำกันทุก release และไม่ให้ Docker cleanup ลบ image เก่า
สลับเฉพาะ `web` และ `worker` (`<compose>` คือสำเนาที่ตัด `exclude_from_hc` แล้ว):

```bash
APP_VERSION=<เวอร์ชันก่อน> docker compose -p <project> --env-file <env> -f <compose> \
  up -d --no-build --no-deps web worker
curl https://<โดเมน>/api/health      # meta.version ต้องเป็นเวอร์ชันก่อน
```

การ deploy จาก Coolify ครั้งถัดไปจะเขียนทับ จึงต้องแก้ source ให้ตรงด้วย
การซ้อมอัตโนมัติทดสอบวิธีนี้: 0.9.0 → 0.8.0 → 0.9.0 บนฐานเดียวกันด้วยบัญชี `ccms_app`
(สองเวอร์ชันนี้มี schema เดียวกัน การย้อนข้าม migration ยังไม่ได้ทดสอบ)

### ค) Restore จาก backup

ใช้เมื่อ schema หรือข้อมูลเสียหายจนโค้ดเก่าใช้ไม่ได้ ทำตาม
[backup-restore.md](backup-restore.md) ด้วยชุดที่สำรองก่อน deploy แล้ว deploy โค้ดที่ตรงกับ
schema ของชุดนั้น **ข้อมูลที่บันทึกหลัง backup จะหาย** ต้องได้รับอนุมัติก่อน

## หลัง rollback

- [ ] `/api/health` และ `/api/ops/status` ปกติ และเวอร์ชันถูกต้อง
- [ ] เข้าสู่ระบบ เปิดรายการ และดาวน์โหลดไฟล์แนบได้
- [ ] worker ส่งอีเมลได้
- [ ] บันทึกสาเหตุ เวลา และข้อมูลที่ได้รับผลกระทบ
