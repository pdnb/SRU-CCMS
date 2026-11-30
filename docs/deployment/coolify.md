# Coolify Deployment (Foundation)

> เอกสารนี้เป็นแนวทางระดับ foundation สำหรับ Phase 1
> ขั้นตอน production hardening, backup automation, monitoring และ rollback
> แบบครบถ้วนจะสรุปใน Phase 9

## ภาพรวม

```
Coolify Project: sru-ccms
├── Application: sru-ccms (Dockerfile, target runner)
├── PostgreSQL (managed service / volume)
├── Redis (managed service / volume)
└── Worker: BullMQ (Docker target `worker`)
```

## สิ่งที่ต้องเตรียม

- Domain + HTTPS (Coolify จัดการผ่าน proxy)
- Dockerfile ที่ repo: `docker/Dockerfile`
- Environment variables ครบ (ดู `.env.example`)
- Volume สำหรับ PostgreSQL / Redis ที่ persist

## ขั้นตอน

### 1. สร้าง services

1. PostgreSQL (persistent volume, backup เปิด)
2. Redis (persistent volume)
3. Application → Build Pack: **Dockerfile**
   - Dockerfile location: `docker/Dockerfile`
   - Target: `runner`
   - Port: `3000`
   - Health check path: `/api/health`

### 2. ตั้ง Environment Variables

ค่าที่จำเป็น (ห้าม commit ลง repo):

```env
NODE_ENV=production
APP_URL=https://ccms.example.ac.th
APP_TIMEZONE=Asia/Bangkok
LOG_LEVEL=info

DATABASE_URL=postgresql://<user>:<password>@<host>:5432/<db>?schema=public
REDIS_URL=redis://<host>:6379

# Phase 2
AUTH_SECRET=<random 32+ bytes>
AUTH_GOOGLE_ID=<google client id>
AUTH_GOOGLE_SECRET=<google client secret>
ALLOWED_EMAIL_DOMAINS=sru.ac.th

# ไฟล์แนบ (Phase 4) — เลือกอย่างใดอย่างหนึ่ง
# แบบ S3-compatible (แนะนำ) bucket ต้องเป็น private
STORAGE_DRIVER=s3
S3_ENDPOINT=
S3_REGION=
S3_BUCKET=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_FORCE_PATH_STYLE=
# แบบ disk: ต้อง mount persistent volume ที่ /app/storage
# STORAGE_DRIVER=local
# STORAGE_LOCAL_DIR=/app/storage
```

ถ้าไม่กำหนดทั้ง S3 และ `STORAGE_DRIVER` ระบบ production จะปฏิเสธการอัปโหลด/ดาวน์โหลด
(กันไฟล์หายตอน redeploy) ค่านี้ถูกตรวจเมื่อใช้ไฟล์ครั้งแรก ไม่ใช่ตอนเริ่มระบบ
จึงควรทดลองอัปโหลดหลัง deploy และ**สำรองไฟล์แนบคู่กับฐานข้อมูล**

reverse proxy ต้องยอมรับ request body อย่างน้อย 11 MB และส่ง `X-Forwarded-Host`
หรือคง `Host` ไว้ตามที่ผู้ใช้เรียก มิฉะนั้นการอัปโหลดจะถูกปฏิเสธ (403)

### 3. Migration

ก่อน rollout เวอร์ชันใหม่ ให้รัน `prisma migrate deploy` เป็น one-shot job

ตัวเลือก:

- ใช้ Docker target `migrate` (build จาก Dockerfile เดียวกัน) แล้วรันครั้งเดียว
- หรือใช้ Coolify "Pre-deployment Command" (ถ้ารองรับ) โดยมี Prisma CLI ใน image

ตัวอย่างคำสั่ง:

```bash
pnpm prisma migrate deploy
```

ห้ามใช้ `prisma migrate dev` หรือ `db push` บน production

### 3.1 Worker (Phase 8)

สร้าง service ที่สองจาก Dockerfile เดียวกัน **target `worker`** ไม่ต้องเปิดพอร์ตหรือโดเมน

- environment ชุดเดียวกับเว็บ โดย `DATABASE_URL`, `REDIS_URL`, `AUTH_SECRET`, `APP_URL`
  และ `SMTP_*`, `MAIL_FROM` **ต้องตรงกัน** (`AUTH_SECRET` ใช้ถอดรหัสลิงก์รีเซ็ตรหัสผ่านในคิว)
- เว็บต้องตั้ง `SMTP_HOST` ด้วย เพราะเว็บเป็นผู้ตัดสินว่าจะเข้าคิวอีเมลหรือไม่
- image มี healthcheck จาก heartbeat ของ relay และหยุดแบบ graceful เมื่อได้ SIGTERM
- Redis ต้องตั้ง `maxmemory-policy noeviction` และควรเปิด persistence
- build โดยไม่ระบุ `--target` ได้ image ของเว็บ

> **หมายเหตุเรื่อง build:** `next build` ต้องมี `DATABASE_URL`/`REDIS_URL`
> เชิงรูปแบบเพื่อให้ env validation ผ่านตอนเก็บ page data
> Dockerfile stage `builder` ตั้ง placeholder ไว้ให้แล้ว
> ค่าจริงถูก inject ตอน runtime เท่านั้น (ไม่ฝังใน image)

### 4. Health check & rollout

- Health path: `/api/health` (200 = พร้อม, 503 = dependency ล่ม)
- ตั้ง start period ให้พอสำหรับ cold start
- เปิด zero-downtime rollout ถ้าใช้ได้

### 5. Backup

- เปิด automated backup ของ PostgreSQL
- เก็บ backup นอก volume (S3/remote)
- ทดสอบ restore ก่อน go-live

## Security checklist (production)

- [ ] HTTPS บังคับใช้ (HSTS เปิดจาก app เมื่อ `NODE_ENV=production`)
- [ ] Secrets เก็บใน Coolify environment ไม่ใช่ repo
- [ ] ไม่มี dev secret / debug mode
- [ ] PostgreSQL ไม่เปิด public port
- [ ] Redis ต้องมี password หรือ private network
- [ ] จำกัดสิทธิ์ผู้ใช้ Coolify
- [ ] ตรวจ log ไม่มี password/token
- [ ] อัปเดต dependency ตามรอบ

## Phase 9 จะเพิ่ม

- Production compose/Coolify template ครบถ้วน
- ตั้ง resource limit และ restart policy ของ worker
- Object storage (S3) + signed URL
- Monitoring/alerting
- Backup automation + restore drill
- Rollback procedure ที่ทดสอบแล้ว
