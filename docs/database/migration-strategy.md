# Database Migration Strategy

## เครื่องมือ

- Prisma Migrate (SQL migration files)
- Config: `prisma.config.ts` (Prisma 7)
- Schema: `prisma/schema.prisma`

## Workflow

### Development

```bash
# แก้ schema.prisma แล้วสร้าง + apply migration
pnpm db:migrate --name <change_name>

# ตรวจสถานะ
pnpm db:status

# seed ข้อมูลตั้งต้น (idempotent)
pnpm db:seed
```

- Migration file ถูกสร้างใน `prisma/migrations/<timestamp>_<name>/migration.sql`
- **ต้อง review SQL** ก่อน commit ทุกครั้ง (ตรวจ destructive change)
- ห้ามแก้ migration ที่ apply แล้ว — สร้าง migration ใหม่

### CI / Production

```bash
pnpm prisma generate
pnpm db:deploy     # prisma migrate deploy
```

- ใช้ `migrate deploy` เท่านั้น (ไม่ใช้ `migrate dev` / `db push`)
- รันเป็น one-shot job ก่อน rollout app instance ใหม่
- Docker target `migrate` เตรียมไว้สำหรับงานนี้

## Shadow database

- `migrate dev` ใช้ shadow database เพื่อตรวจ drift
- ผู้ใช้ PostgreSQL ต้องมีสิทธิ์สร้าง database (local: superuser)
- ถ้า production ใช้ managed PostgreSQL ที่ไม่ให้สร้าง DB ให้กำหนด
  `shadowDatabaseUrl` ใน `prisma.config.ts` (เฉพาะ dev/CI)

## กติกา

1. **Forward-only** — ไม่มี down migration; การย้อนกลับใช้ backup/PITR
2. **Expand → Migrate → Contract** สำหรับการเปลี่ยนที่กระทบข้อมูล:
   เพิ่มคอลัมน์ใหม่ → backfill → เปลี่ยนโค้ด → ลบคอลัมน์เก่าในภายหลัง
3. **Destructive changes** (drop column/table) ต้องมี backup และอนุมัติ
4. **Zero-downtime** — หลีกเลี่ยง lock นาน, สร้าง index ด้วย `CONCURRENTLY` เมื่อเหมาะสม
5. **Naming** — `<timestamp>_<snake_case_description>`
6. **Data seed** — ใช้ upsert และรันซ้ำได้ (idempotent)

## Verification checklist (ก่อน merge)

- [ ] `pnpm db:status` = up to date
- [ ] migration apply บนฐานข้อมูลเปล่าสำเร็จ
- [ ] `pnpm typecheck` / `pnpm build` ผ่าน
- [ ] seed รันซ้ำแล้วไม่สร้างข้อมูลซ้ำ
- [ ] ไม่มี secret/ข้อมูลจริงใน seed

## Backup & Restore

- Production: เปิด automated backup ของ PostgreSQL (Coolify volume snapshot หรือ pg_dump ตามรอบ)
- ทดสอบ restore อย่างน้อยก่อน go-live และหลังเปลี่ยนโครงสร้างสำคัญ
- เก็บ backup นอก volume หลัก (object storage/เครื่องอื่น)
- จดบันทึก RPO/RTO ที่ต้องการใน Phase 9

## Rollback

1. หยุด rollout
2. Rollback application image ไปเวอร์ชันก่อนหน้า (ถ้า schema ยัง compatible)
3. ถ้า schema เปลี่ยนแบบเข้ากันไม่ได้ → restore จาก backup/PITR แล้ว deploy โค้ดที่ตรงกัน
4. บันทึก incident และสาเหตุ
