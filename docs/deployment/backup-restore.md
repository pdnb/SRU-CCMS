# Backup และ Restore

## สิ่งที่สำรอง

service `backup` สร้างชุดละหนึ่งโฟลเดอร์ ตั้งชื่อด้วยเวลา UTC ใน volume `backups`

| ไฟล์ | เนื้อหา |
|---|---|
| `db.dump` | `pg_dump` แบบ custom ของทั้งฐาน |
| `files.tar` | ไฟล์แนบทั้งหมด (จาก S3 หรือ volume) ยกเว้น `health/` |
| `counts.tsv` | จำนวนแถวทุกตาราง จาก snapshot เดียวกับ dump |
| `referenced.tsv` | SHA-256 และ key ของไฟล์ที่ฐานอ้างถึง จาก snapshot เดียวกัน |
| `meta.txt`, `SHA256SUMS` | ข้อมูลของชุดและ checksum |

ไฟล์ถูกคัดลอก**หลัง** dump ได้ เพราะระบบเขียนไฟล์ก่อนบันทึกแถว และ key ไม่ถูกใช้ซ้ำ

**ไม่ได้สำรอง:** Redis (คิวและตัวนับ — อีเมลแจ้งเตือนที่ค้างอยู่ใน PostgreSQL แต่ลิงก์รีเซ็ต
รหัสผ่านที่รอส่งจะหาย) และ environment variables — **ต้องเก็บสำเนา secret และ private key
แยกต่างหาก** (ถ้า `AUTH_SECRET` เปลี่ยน ผู้ใช้ทุกคนต้องเข้าสู่ระบบใหม่)

## ตารางเวลา

- ทุกวันเวลา `BACKUP_TIME` (01:00 น. Asia/Bangkok) และทันทีเมื่อยังไม่มีชุดใดเลย
- ล้มเหลวจะลองใหม่หลัง 1 ชั่วโมง
- ตรวจ restore อัตโนมัติสัปดาห์ละครั้ง (`BACKUP_RESTORE_CHECK_DAY`, 7 = อาทิตย์)
- เก็บในเครื่อง `BACKUP_RETENTION_DAYS` (14) วัน และไม่ลบชุดล่าสุด
- **ข้อมูลอาจหายได้ถึง 24 ชั่วโมง (RPO)** ถ้าต้องการน้อยกว่านี้ต้องใช้ WAL archiving/PITR ซึ่งยังไม่มี

## สำเนานอกเครื่อง

ตั้ง `BACKUP_OFFSITE_*` และ `BACKUP_AGE_RECIPIENT` ไฟล์ข้อมูลของสำเนานอกเครื่อง
(`db.dump`, `files.tar`) เข้ารหัสด้วย [age](https://github.com/FiloSottile/age) และตรวจการส่ง
ด้วย `rclone check` ส่วน `counts.tsv` (จำนวนแถว), `referenced.tsv` (hash และ key ของไฟล์
ไม่มีชื่อไฟล์เดิม) และ `meta.txt` **ไม่เข้ารหัส**

ชุดในเครื่อง**ไม่เข้ารหัส** (อยู่เครื่องเดียวกับฐานจริง) จึงตรวจ restore อัตโนมัติได้
โดย private key ไม่ต้องอยู่บนเซิร์ฟเวอร์

- บัญชีที่ใช้ส่งไม่ควรมีสิทธิ์ลบ และเปิด versioning/object lock ถ้าผู้ให้บริการรองรับ
- ระบบ**ไม่ลบ**สำเนานอกเครื่อง ต้องตั้ง lifecycle rule ให้หมดอายุเอง
- backup มีข้อมูลส่วนบุคคลและ password hash ต้องกำหนดผู้เข้าถึงตามนโยบายของมหาวิทยาลัย

## คำสั่ง

รันใน container `backup` (ใน Coolify ใช้ Terminal ของ service `backup`)

```bash
/opt/backup/backup.sh              # สำรองทันที (ทำก่อน deploy ทุกครั้ง)
/opt/backup/verify-restore.sh      # กู้ชุดล่าสุดลงฐานชั่วคราว ตรวจแล้วลบ
ls /backups                        # รายการชุด
```

`verify-restore.sh` สร้างฐาน `restore_check_*` บน PostgreSQL ตัวจริงชั่วคราว จึงต้องมี
พื้นที่ดิสก์ว่างพอสำหรับฐานอีกชุด และพื้นที่ใน container สำหรับไฟล์แนบทั้งหมด
(ยังไม่ได้ทดสอบกับข้อมูลปริมาณมาก)

## กู้คืนเมื่อข้อมูลหาย

`restore.sh` ทำงานเฉพาะเมื่อฐานปลายทางและที่เก็บไฟล์**ว่าง** ไม่ลบหรือทับข้อมูลให้เอง
ทำบนเซิร์ฟเวอร์จากโฟลเดอร์ของ repository โดยใช้ environment ชุดเดียวกับ production
และชื่อ project เดียวกับที่ Coolify ใช้ (ดูจาก `docker compose ls`)

1. หยุด `web`, `worker`, `backup`
2. ถ้า volume เดิมยังอยู่แต่ข้อมูลเสีย ให้**สำรองหรือ snapshot เก็บไว้ก่อน** แล้วจึงลบ `pgdata`
   (และ `appstorage` หรือเตรียม bucket ว่าง) **การลบ volume ย้อนกลับไม่ได้**
3. เริ่ม `db` และ `redis` (ฐานใหม่ที่ว่าง)
4. สำหรับชุดนอกเครื่อง วาง private key ที่ `<dir>/age.key` ให้ uid 1001 อ่านได้
   ตั้ง `BACKUP_IDENTITY_DIR=<dir>` และตั้ง `RESTORE_TO_S3=true` ถ้ากู้ไฟล์ขึ้น bucket
5. เตรียมไฟล์ compose สำหรับรันเอง: ไฟล์ production มี `exclude_from_hc` ที่ Docker Compose
   ปกติไม่รับ

```bash
sed '/exclude_from_hc/d' docker/docker-compose.prod.yml > docker/.rehearsal.manual.yml
sed 's/file: docker-compose.prod.yml/file: .rehearsal.manual.yml/' \
  docker/docker-compose.restore.yml > docker/.rehearsal.manual-restore.yml
C="docker compose -p <project> --env-file <env> -f docker/.rehearsal.manual.yml -f docker/.rehearsal.manual-restore.yml"
```

6. กู้คืน

```bash
$C run --rm --no-deps restore /opt/backup/restore.sh offsite:<ชื่อชุด>
# หรือจากชุดใน volume:  $C run --rm --no-deps restore /opt/backup/restore.sh /backups/<ชื่อชุด>
```

สคริปต์ตรวจ checksum, จำนวนแถว และ SHA-256 ของไฟล์แนบก่อนรายงานว่าสำเร็จ

7. **deploy ใหม่** เพื่อให้ `release` apply migration และ**คืนสิทธิ์ให้บัญชี `ccms_app`**
   ซึ่งไม่รวมอยู่ในการ restore
8. ลบ private key และไฟล์สำเนา compose ออกจากเซิร์ฟเวอร์ ตรวจ `/api/ops/status`
   และสุ่มเปิดข้อมูลกับไฟล์แนบ
9. บันทึกเหตุการณ์ และแจ้งผู้ใช้ว่าข้อมูลหลังเวลาของชุด backup หายไป

## การซ้อมตามรอบ

การตรวจอัตโนมัติพิสูจน์เฉพาะชุด**ในเครื่อง** อย่างน้อยทุกไตรมาสให้ดาวน์โหลดชุดนอกเครื่อง
ถอดรหัสด้วย private key และ restore บนเครื่องทดสอบ พร้อมจดเวลาที่ใช้ (RTO)
