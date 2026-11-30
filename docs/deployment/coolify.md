# Deploy บน Coolify

อ้างอิงการตัดสินใจ: [ADR-0011](../architecture/adr/0011-production-deployment.md) ·
[Backup และ restore](backup-restore.md) · [Rollback](rollback.md) · [Monitoring](monitoring.md)

> **สถานะการยืนยัน:** ไฟล์ compose นี้ทดสอบด้วยการซ้อมในเครื่อง (`pnpm test:deploy`) หลัง Traefik
> แบบ HTTPS แต่ **ยังไม่เคย deploy บน Coolify จริง** ขั้นตอนใน UI อ้างอิงจาก
> [เอกสาร Docker Compose build pack](https://coolify.io/docs/applications/build-packs/docker-compose)
> ชื่อเมนูอาจต่างตามเวอร์ชัน ให้ทำเครื่องหมายใน [checklist ตรวจรับ](#checklist-ตรวจรับบน-coolify)

## ภาพรวม

| Service | หน้าที่ | ข้อมูลถาวร |
|---|---|---|
| `db` | PostgreSQL 18 | volume `pgdata` |
| `redis` | rate limit และคิว BullMQ (`noeviction`, AOF, มีรหัสผ่าน) | volume `redisdata` |
| `release` | รันครั้งเดียวทุก deploy: preflight → migrate → seed → สิทธิ์บัญชีของแอป | — |
| `web` | Next.js (พอร์ต 3000) | volume `appstorage` (ใช้เมื่อ `STORAGE_DRIVER=local`) |
| `worker` | งานพื้นหลังและอีเมล | — |
| `backup` | สำรองข้อมูลตามเวลาและตรวจ restore | volume `backups` |

ไม่มี service ใดเปิดพอร์ตออกนอกเครื่อง มีเพียง `web` ที่ proxy ของ Coolify เข้าถึง
`web` และ `worker` ต่อฐานด้วย `ccms_app` ซึ่งอ่านเขียนข้อมูลได้ แต่ `TRUNCATE`, `ALTER`
หรือปิด trigger ไม่ได้ ส่วน `release` และ `backup` ใช้บัญชีเจ้าของฐาน

## สิ่งที่ต้องเตรียม

- เซิร์ฟเวอร์ที่ติดตั้ง Coolify (แนะนำ RAM อย่างน้อย 4 GB เพราะ build บนเครื่อง
  ตัวเลขนี้เป็นคำแนะนำ ยังไม่ได้วัด)
- DNS ของโดเมนชี้มาที่เซิร์ฟเวอร์ และเปิดพอร์ต 80/443 (ใช้ออกใบรับรอง Let's Encrypt)
- Git repository ที่ Coolify อ่านได้
- bucket แบบ **private** บน S3-compatible storage สำหรับไฟล์แนบ (หรือใช้ `local`)
- bucket บนเครื่องอื่นสำหรับ backup นอกเครื่อง
- บัญชี SMTP ของมหาวิทยาลัย และ (ถ้าใช้) Google OAuth client

## 1. สร้าง secret บนเครื่องของผู้ดูแล

```bash
openssl rand -base64 48        # AUTH_SECRET
openssl rand -hex 24           # POSTGRES_PASSWORD, APP_DB_PASSWORD, REDIS_PASSWORD, MONITORING_TOKEN (คนละค่า)
age-keygen -o ccms-backup.key  # บรรทัด public key → BACKUP_AGE_RECIPIENT
```

รหัสผ่านถูกใส่ใน connection URL จึงใช้เฉพาะตัวอักษรและตัวเลข
**เก็บ `ccms-backup.key` ไว้นอกเซิร์ฟเวอร์ อย่างน้อยสองที่** ถ้าหายจะกู้สำเนานอกเครื่องไม่ได้

## 2. สร้าง resource

1. New Resource → เลือก repository และ branch ที่จะ deploy
2. Build strategy: **Docker Compose**
3. Base Directory `/` · Docker Compose Location `/docker/docker-compose.prod.yml`
4. Domains: เลือก service **`web`** แล้วกรอก `https://<โดเมน>:3000`
   (เลข 3000 บอก proxy ว่าส่งเข้าพอร์ตใดของ container ผู้ใช้ยังเข้าผ่าน 443)
5. **ห้าม**กำหนดโดเมนหรือ `ports:` ให้ `db` และ `redis`

`build.context` ในไฟล์ compose เป็น `..` (สัมพันธ์กับโฟลเดอร์ `docker/`) ถ้า Coolify แจ้งว่า
หา build context ไม่พบ ให้ใช้ตัวเลือกใน UI ที่ให้โฟลเดอร์ของ compose เป็นฐาน
แล้วบันทึกผลไว้ในเอกสารนี้ (ยังไม่ได้ยืนยันบนเครื่องจริง)

## 3. Environment variables

ค่าและคำอธิบายทั้งหมดอยู่ใน [`docker/production.env.example`](../../docker/production.env.example)
ค่าที่ compose บังคับ (`${VAR:?}`): `APP_URL`, `AUTH_SECRET`, `POSTGRES_PASSWORD`,
`APP_DB_PASSWORD`, `REDIS_PASSWORD`, `STORAGE_DRIVER`

- `APP_URL` คือโดเมนจริงแบบ `https://` (ไม่มี `:3000`)
- ตั้ง `APP_VERSION` ใหม่ทุก release (เช่น `0.9.0`) เพื่อใช้ rollback
- รอบแรกต้องมี `SEED_ADMIN_USERNAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`
  (อย่างน้อย 12 ตัว มีอักขระอย่างน้อย 3 ประเภท)
- ตั้งเป็นตัวแปรตอน runtime ไม่ต้องส่งเป็น build argument

ถ้าค่าใดอ่อนหรือเป็นค่าตัวอย่าง service จะไม่เริ่ม และพิมพ์รหัสเหตุผลใน log
(`"check":"preflight"`) เช่น `AUTH_SECRET`, `DATABASE_PASSWORD`, `APP_URL`, `LOG_LEVEL`

## 4. Deploy

กด Deploy ลำดับที่ควรเห็น: `db`/`redis` healthy → `release` จบด้วย `Release: completed`
(exit 0) → `web`, `worker`, `backup` เริ่ม

`release` มี `exclude_from_hc: true` ซึ่งเป็น key ของ Coolify เพื่อไม่ให้ container ที่จบแล้ว
ทำให้ทั้ง stack ถูกรายงานว่าไม่ healthy (Docker Compose ปกติไม่รับ key นี้)

ถ้า `release` ล้มเหลว เวอร์ชันใหม่จะไม่เริ่ม ให้อ่าน log ของ `release` ก่อน
**ข้อจำกัด:** compose นี้ไม่มี rolling update จึงควรถือว่ามีช่วงหยุดให้บริการสั้น ๆ ทุกครั้ง
ที่ deploy และ deploy นอกเวลาราชการ

## 5. หลัง deploy ครั้งแรก

1. เข้าสู่ระบบด้วยผู้ดูแลเริ่มต้น เปลี่ยนรหัสผ่านตามที่ระบบบังคับ
2. **ลบ `SEED_ADMIN_PASSWORD`** ออกจาก Coolify (seed ไม่สร้างผู้ดูแลซ้ำเมื่อมี `SUPER_ADMIN` แล้ว)
3. ตั้งค่าตามหัวข้อ "ตั้งค่าก่อนใช้" ใน [README](../../README.md)
4. อัปโหลดและดาวน์โหลดไฟล์แนบหนึ่งไฟล์
5. ตั้ง uptime monitor ตาม [monitoring.md](monitoring.md) และรอให้สถานะเป็น `ok`

seed รันทุก release โดย**ไม่ทับ**การตั้งค่าของผู้ดูแล: เพิ่มสิทธิ์เริ่มต้นเฉพาะบทบาทใหม่หรือ
permission ใหม่ (`SUPER_ADMIN` ได้ครบเสมอ) การตั้ง `SEED_RESET_ROLE_PERMISSIONS=true`
จะคืนค่าเริ่มต้นของทุกบทบาทระบบ ใช้เมื่อต้องการเท่านั้น และไม่อยู่ใน compose

## Network และ HTTPS

- ใบรับรองและการ redirect HTTP→HTTPS จัดการโดย proxy ของ Coolify ส่วนแอปส่ง HSTS เอง
- proxy ต้องรับ request body อย่างน้อย 11 MB และคง `Host` หรือส่ง `X-Forwarded-Host`
  มิฉะนั้นการอัปโหลดจะได้ 403
- rate limit และประวัติเข้าสู่ระบบใช้ IP จาก `X-Forwarded-For` การซ้อมยืนยันว่า Traefik
  ค่าเริ่มต้นเขียนทับค่าที่ client ส่งมา **ห้าม**เปิด `forwardedHeaders.insecure`
  ถ้ามี load balancer หรือ CDN อยู่หน้า Coolify ต้องกำหนด trusted IPs และตรวจซ้ำ

## Object storage

- bucket ต้อง private (ระบบดาวน์โหลดผ่านตัวเองเสมอ ไม่ใช้ public URL)
- บัญชีของแอปต้องอ่าน เขียน และลบใน bucket นั้นได้ (ลบใช้เมื่อ upload ล้มเหลวและตอนตรวจ storage)
- `S3_FORCE_PATH_STYLE=true` สำหรับ server ที่ไม่รองรับ virtual-hosted style
- แบบ `local` ใช้ได้กับเซิร์ฟเวอร์เครื่องเดียว ไฟล์อยู่ใน volume `appstorage`

## Security checklist

- [ ] HTTPS และใบรับรองถูกต้อง
- [ ] secret อยู่ใน Coolify เท่านั้น และ private key ของ backup ไม่อยู่บนเซิร์ฟเวอร์
- [ ] `db`, `redis` ไม่มีโดเมนหรือพอร์ตสาธารณะ
- [ ] ลบ `SEED_ADMIN_PASSWORD` แล้ว
- [ ] จำกัดผู้ใช้ Coolify และเปิด 2FA (ผู้ที่เข้า Coolify ได้ เข้าถึงข้อมูลทั้งหมดได้)
- [ ] ทดสอบ Google OAuth และ SMTP จริง
- [ ] log ไม่มีรหัสผ่านหรือโทเค็น

## Checklist ตรวจรับบน Coolify

ต้องทำบนเครื่องจริง การซ้อมในเครื่องแทนไม่ได้

- [ ] deploy จาก repository สำเร็จ และ Coolify แสดง stack เป็น healthy
- [ ] โดเมนจริงเปิดผ่าน HTTPS ด้วยใบรับรอง Let's Encrypt
- [ ] อัปโหลดและดาวน์โหลดไฟล์แนบขนาดใกล้ 10 MB ผ่าน proxy บน bucket จริง
- [ ] อีเมลรีเซ็ตรหัสผ่านถึงผู้รับผ่าน SMTP จริง
- [ ] Redeploy แล้วข้อมูลและไฟล์ยังอยู่ (volume ไม่ถูกสร้างใหม่)
- [ ] หยุด `web` แล้ว `worker` ยังทำงาน และกลับกัน
- [ ] `/api/ops/status` ตอบ `ok` โดย `backup.offsite = true`
- [ ] ดาวน์โหลด backup จาก bucket จริงแล้ว restore บนเครื่องทดสอบได้
- [ ] ทดลอง rollback หนึ่งรอบ
