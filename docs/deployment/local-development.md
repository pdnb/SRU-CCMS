# Local Development

## สิ่งที่ต้องมี

| เครื่องมือ | เวอร์ชัน |
|---|---|
| Node.js | 24+ (ทดสอบบน 26) |
| pnpm | 10.28 |
| PostgreSQL | 18 |
| Redis | 8 |
| Docker (ทางเลือก) | 29+ / Compose v2 |

## ตั้งค่าครั้งแรก

```bash
pnpm install
cp .env.example .env
```

แก้ `DATABASE_URL` / `REDIS_URL` ให้ตรงกับเครื่อง:

```env
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/sru_ccms_dev?schema=public
REDIS_URL=redis://127.0.0.1:6379
APP_TIMEZONE=Asia/Bangkok
```

สร้างฐานข้อมูล:

```bash
psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE sru_ccms_dev"
```

สร้าง client + migration + seed:

```bash
pnpm prisma generate
pnpm db:migrate
pnpm db:seed
```

รัน:

```bash
pnpm dev
```

- App: http://localhost:3000
- Health: http://localhost:3000/api/health

## ใช้ Docker Compose

```bash
docker compose -f docker/docker-compose.yml up -d --build
docker compose -f docker/docker-compose.yml run --rm migrate
```

- App: http://localhost:3000
- PostgreSQL: `localhost:5433`
- Redis: `localhost:6380`

## คำสั่งที่ใช้บ่อย

| คำสั่ง | หมายเหตุ |
|---|---|
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier |
| `pnpm test` | Vitest |
| `pnpm build` | production build |
| `pnpm db:status` | สถานะ migration |
| `pnpm db:reset` | reset DB (dev เท่านั้น) |

## ไฟล์แนบ

ค่าเริ่มต้นเก็บในโฟลเดอร์ `storage/` (ถูก ignore จาก Git)

เทสต์ของ S3 driver จะถูกข้าม เว้นแต่ตั้ง `TEST_S3_ENDPOINT`
ตัวอย่างรันกับ S3-compatible server ชั่วคราว:

```bash
docker run -d --rm --name sru-ccms-s3test -p 127.0.0.1:7071:7070 \
  -e ROOT_ACCESS_KEY=testkey -e ROOT_SECRET_KEY=testsecret123 \
  --entrypoint sh versity/versitygw:latest \
  -c "mkdir -p /tmp/data && exec versitygw posix /tmp/data"
TEST_S3_ENDPOINT=http://127.0.0.1:7071 pnpm test
docker stop sru-ccms-s3test
```

> รัน Vitest ผ่าน `pnpm test` หรือ `pnpm exec vitest` (บน Windows `npx vitest`
> อาจโหลด Vitest ซ้ำสองชุดแล้วแจ้ง "failed to find the current suite")

## Troubleshooting

### เวลาของข้อมูลเก่าช้ากว่าจริง 7 ชั่วโมง

เกิดกับแถวที่สร้างก่อนเวอร์ชัน 0.5.0 บน PostgreSQL ที่ตั้ง timezone ไม่ใช่ UTC
(ตรวจด้วย `SHOW timezone`) ตั้งแต่ 0.5.0 ข้อมูลใหม่ถูกต้อง ฐาน development ที่ไม่ต้องการ
เก็บข้อมูลเดิมสามารถใช้ `pnpm db:reset` (**ลบข้อมูลทั้งหมด**) แล้ว `pnpm db:seed`

### PowerShell บล็อก `pnpm.ps1`

Windows ที่ ExecutionPolicy เป็น Restricted จะรัน `pnpm` ไม่ได้ ให้ใช้ `pnpm.cmd`:

```powershell
& "$env:APPDATA\npm\pnpm.cmd" install
```

หรือเปลี่ยน policy เฉพาะ process:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

### `spawn EPERM` ตอน `pnpm install`

เกิดในสภาพแวดล้อมที่จำกัด การ spawn process แบบ pipe ให้รัน:

```bash
pnpm install --ignore-scripts
pnpm prisma generate
```

หรือรันใน terminal ปกติ/เครื่องที่ไม่มีข้อจำกัด

### พอร์ตชนกัน

- PostgreSQL ในเครื่องใช้ 5432 → Docker Compose map เป็น 5433
- Redis ในเครื่องใช้ 6379 → Docker Compose map เป็น 6380
- ถ้า 3000 ถูกใช้ ให้ `pnpm dev -p 3001`

### Docker daemon ไม่ทำงาน

ตรวจสอบ Docker Desktop / WSL2:

```bash
docker info
```

ถ้าใช้ Linux container ไม่ได้ ให้พัฒนากับ PostgreSQL/Redis ที่ติดตั้งในเครื่องแทน
(ดู `.env`)

### Build โดยไม่มีไฟล์ `.env`

`next build` ต้องประเมิน server modules ระหว่างเก็บ page data จึงต้องมี
`DATABASE_URL`/`REDIS_URL` ที่ถูกต้องเชิงรูปแบบ (ไม่ต้องเชื่อมต่อจริง)
Dockerfile ได้ตั้งค่า placeholder ไว้ใน stage `builder` แล้ว

ถ้า build นอก Docker ให้ export ค่า placeholder:

```bash
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build \
REDIS_URL=redis://127.0.0.1:6379 \
pnpm build
```

ส่วน `prisma generate` ทำงานได้แม้ไม่มี `.env` เพราะ `prisma.config.ts`
มี placeholder fallback สำหรับงาน code generation

### หน้าเว็บขึ้น 503 ที่ `/api/health`

แปลว่า dependency อย่างน้อยหนึ่งตัวไม่พร้อม:

- ตรวจ `DATABASE_URL` และรัน `pnpm db:status`
- ตรวจ Redis: `redis-cli ping`
- ดู log ฝั่ง server (pino JSON) เพื่อหาสาเหตุ
