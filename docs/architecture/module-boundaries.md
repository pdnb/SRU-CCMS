# Module Boundaries

## หลักการ

1. **Modular Monolith** — deploy เป็น process เดียว แต่แบ่งโค้ดตาม domain
2. **ชั้นบนเรียกชั้นล่างได้เท่านั้น** — Presentation → Domain → Infrastructure
3. **ห้าม import ข้ามโมดูลแบบลึก** — ใช้ public service/interface ของโมดูลนั้น
4. **UI ไม่มี business logic** — คำนวณ/ตรวจสอบ/บันทึกทำใน service
5. **Server-side authorization** — ทุก entry point ตรวจสิทธิ์ก่อนทำงาน

## โครงสร้างโมดูล (เป้าหมาย)

```
src/modules/<module>/
  index.ts          # public API ของโมดูล (service + types ที่อนุญาตให้ใช้)
  service.ts        # business logic
  schema.ts         # Zod schemas
  types.ts          # domain types
  repository.ts     # data access (ถ้าซับซ้อน)
  __tests__/        # unit tests ของโมดูล
```

Phase 1 ยังไม่มีโมดูลธุรกิจ — `src/modules/README.md` ระบุรายชื่อและ Phase

## Dependency rules

| From | To | อนุญาต |
|---|---|---|
| `src/app`, `src/components` | `src/services`, `src/modules/*` (public) | ✅ |
| `src/app`, `src/components` | `src/lib/*` (utility ที่ปลอดภัย) | ✅ |
| `src/components` | `src/lib/db`, `src/lib/redis` | ❌ |
| `src/services` | `src/lib/*` | ✅ |
| `src/modules/a` | `src/modules/b` (deep import) | ❌ |
| `src/modules/a` | `src/modules/b/index.ts` | ✅ (ถ้าจำเป็น) |
| `src/lib/*` | `src/app`, `src/components` | ❌ |

## ตัวอย่างที่ถูกต้อง

```ts
// src/app/(dashboard)/tasks/page.tsx
import { listTasks } from "@/modules/work-management";

export default async function TasksPage() {
  const tasks = await listTasks({ page: 1, pageSize: 20 });
  return <TaskTable data={tasks} />;
}
```

```ts
// src/modules/work-management/service.ts
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { requirePermission } from "@/modules/identity"; // public API

export async function listTasks(input: ListTasksInput) {
  await requirePermission("task:read");
  return prisma.task.findMany({ /* filters + pagination */ });
}
```

## Anti-patterns

- เขียน Prisma query ใน component
- ตรวจสิทธิ์ด้วยการซ่อนเมนู/ปุ่มเพียงอย่างเดียว
- ใช้ `any` หรือ cast เพื่อข้าม type
- import `@/lib/db/prisma` ใน client component
- สร้าง business logic ซ้ำในหลายหน้า แทนที่จะเรียก service เดียว
