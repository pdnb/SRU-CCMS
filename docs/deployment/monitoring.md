# Monitoring

## Endpoint

| Endpoint | ใช้กับ | ยืนยันตัว | 503 เมื่อ |
|---|---|---|---|
| `GET /api/health` | healthcheck ของ container | ไม่มี | database หรือ Redis ไม่ตอบ |
| `GET /api/ops/status` | uptime monitor ภายนอก | `Authorization: Bearer <MONITORING_TOKEN>` | มี alert ระดับ `critical` |

`/api/ops/status` ปิดอยู่ (404) จนกว่าจะตั้ง `MONITORING_TOKEN` อย่างน้อย 32 ตัวอักษร
จำกัด 60 ครั้ง/นาที ต่อ IP การเรียกแต่ละครั้งเขียน อ่าน และลบไฟล์เล็กหนึ่งไฟล์ใน storage
ควรเรียกทุก 1–5 นาที storage ไม่อยู่ใน `/api/health` โดยตั้งใจ: ผู้ให้บริการ storage ล่ม
ไม่ควรทำให้ web ถูกถือว่าเสีย

ตัวอย่างคำตอบ (ย่อ):

```json
{"status":"warning",
 "alerts":[{"code":"BACKUP_NOT_OFFSITE","level":"warning","message":"…"}],
 "checks":{"database":{"status":"ok","latencyMs":3},"redis":{},"storage":{},"worker":{}},
 "mail":{"failed":0,"overdue":0},
 "backup":{"lastSuccessAt":"…","offsite":false,"lastRestoreCheckAt":"…"},
 "meta":{"version":"0.9.0","timestamp":"…"}}
```

## Alert และวิธีรับมือ

| รหัส | ระดับ | ความหมาย | ตรวจ |
|---|---|---|---|
| `DATABASE_DOWN` | critical | PostgreSQL ไม่ตอบ | log ของ `db`, พื้นที่ดิสก์ (ระหว่างนี้ไม่รายงานอีเมลและ backup) |
| `REDIS_DOWN` | critical | Redis ไม่ตอบ | log ของ `redis`; rate limit จะ fail-open (ยังมี account lockout) |
| `STORAGE_DOWN` | critical | เขียนหรืออ่านไฟล์ไม่ได้ | ค่า `S3_*`, สถานะผู้ให้บริการ, สิทธิ์ของ volume |
| `WORKER_DOWN` | critical | ไม่มี heartbeat เกิน 90 วินาที | log ของ `worker` แล้ว restart |
| `BACKUP_MISSING` | critical | ไม่มีประวัติ backup สำเร็จ | log ของ `backup` |
| `BACKUP_STALE` | critical | backup ล่าสุดเกิน `BACKUP_MAX_AGE_HOURS` (26) | log ของ `backup` |
| `RESTORE_CHECK_FAILED` | critical | การตรวจ restore ล่าสุดไม่ผ่าน | [backup-restore.md](backup-restore.md) — อย่าลบชุดเก่า |
| `BACKUP_FAILED` | warning | ความพยายามล่าสุดไม่สำเร็จ (รวมการส่งออกนอกเครื่อง) | log ของ `backup` |
| `BACKUP_NOT_OFFSITE` | warning | ชุดล่าสุดอยู่บนเครื่องเดียว | ค่า `BACKUP_OFFSITE_*` |
| `RESTORE_CHECK_STALE` | warning | ไม่มีการพิสูจน์ restore เกิน 8 วัน | รัน `verify-restore.sh` |
| `EMAIL_FAILED` | warning | มีอีเมลที่ส่งครบ 5 ครั้งไม่สำเร็จ | `/system/settings` แล้วสั่งส่งใหม่ |
| `EMAIL_BACKLOG` | warning | อีเมลค้างเกิน 15 นาที | SMTP และ worker |

## ตั้งค่า monitor

ใช้เครื่องมือใดก็ได้ที่ส่ง HTTP header ได้ (เช่น Uptime Kuma)
**ควรอยู่คนละเครื่องกับระบบ** มิฉะนั้นเมื่อเครื่องล่มจะไม่มีผู้แจ้ง

1. `https://<โดเมน>/api/health` ทุก 1 นาที — แจ้งทันทีเมื่อไม่ใช่ 200
2. `/api/ops/status` พร้อม header ทุก 5 นาที — แจ้งเมื่อไม่ใช่ 200 (critical)
3. สำหรับ warning: monitor แบบค้นข้อความที่ต้องพบ `"status":"ok"` ตั้งลำดับความสำคัญต่ำ
4. เปิดการแจ้งเตือนใบรับรองใกล้หมดอายุ
5. ตั้งการแจ้งเตือนพื้นที่ดิสก์และ RAM ของเซิร์ฟเวอร์ (endpoint นี้ไม่ได้วัด)

**ระบบไม่ส่งการแจ้งเตือนเอง** ถ้าไม่ได้ตั้ง monitor ภายนอก จะไม่มีใครทราบเมื่อ backup ล้มเหลว

## Log

ทุก service เขียน log ลง stdout (แอปเป็น JSON) และ compose หมุนไฟล์ที่ 10 MB × 5 ต่อ service
ยังไม่มีการรวม log ภายนอก, metrics หรือ tracing
