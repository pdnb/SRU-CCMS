# API & Server Actions — Phase 2 (Auth & Administration)

เอกสารนี้สรุป interface ฝั่ง server ที่เพิ่มใน Phase 2 (Route Handlers, Server Actions,
permission codes) เพื่อให้ทีม/Phase ถัดไปอ้างอิงได้

## Route Handlers

| Method | Path | สิทธิ์ | คำอธิบาย |
|---|---|---|---|
| GET/POST | `/api/auth/[...nextauth]` | public | Auth.js: csrf, signin, callback, session, signout |
| GET | `/api/health` | public | Health check (DB + Redis) — ใช้กับ Coolify |
| GET | `/api/me` | authenticated | คืน `user` + `roles` + `permissions` + `scope`; 401 ถ้าไม่ล็อกอิน |
| GET | `/api/system/users` | `system.users.read` | รายการผู้ใช้ (`page`, `pageSize`, `q`, `status`, `roleCode`) |

### Response ตัวอย่าง `/api/me`

```json
{
  "user": {
    "id": "uuid",
    "username": "admin",
    "email": "admin@sru.ac.th",
    "displayName": "ผู้ดูแลระบบสูงสุด",
    "roles": [{ "code": "SUPER_ADMIN", "name": "ผู้ดูแลระบบสูงสุด", "scope": "ALL" }],
    "permissions": ["dashboard.view", "system.users.read", "..."],
    "scope": "ALL",
    "mustChangePassword": true
  }
}
```

### Error shape

```json
{ "error": { "code": "UNAUTHENTICATED", "message": "กรุณาเข้าสู่ระบบ" } }
```

| HTTP | code | ความหมาย |
|---|---|---|
| 401 | `UNAUTHENTICATED` | ไม่มี session / session ถูก revoke |
| 403 | `FORBIDDEN` | มี session แต่ไม่มีสิทธิ์ |
| 400 | `WEAK_PASSWORD`, `INVALID_RESET_TOKEN`, … | validation/business error |
| 409 | `DUPLICATE_IDENTIFIER`, `DUPLICATE_EMAIL` | ข้อมูลซ้ำ |
| 423 | `ACCOUNT_LOCKED` | บัญชีถูกล็อกชั่วคราว (เฉพาะ login flow) |
| 429 | `RATE_LIMITED` | พยายามเข้าสู่ระบบบ่อยเกินไป |
| 500 | `INTERNAL_ERROR` | ข้อผิดพลาดภายใน (ไม่เปิดเผยรายละเอียด) |

## Server Actions

ทุก action เป็น `"use server"`, ตรวจ permission ด้วย `actorForPermission()` และ
เขียน audit log ผ่าน service

### Authentication — `src/modules/identity/actions/auth-actions.ts`

| Action | สิทธิ์ | หมายเหตุ |
|---|---|---|
| `loginAction` | public | Credentials login (rate limit + lockout) |
| `googleLoginAction` | public | เริ่ม Google OAuth |
| `logoutAction` | authenticated | เขียน audit `auth.logout` แล้ว signOut |
| `requestPasswordResetAction` | public | ตอบแบบไม่เปิดเผยว่ามีบัญชีหรือไม่ |
| `resetPasswordAction` | public (มี token) | token ใช้ครั้งเดียว |
| `changePasswordAction` | authenticated | revoke ทุก session |

### User administration — `src/modules/identity/actions/user-actions.ts`

| Action | Permission |
|---|---|
| `createUserAction` | `system.users.create` |
| `updateUserAction` | `system.users.update` |
| `setUserStatusAction` | `system.users.update` |
| `unlockUserAction` | `system.users.update` |
| `forceSignOutAction` | `system.users.update` |
| `assignRolesAction` | `system.users.assign_roles` |
| `adminResetPasswordAction` | `system.users.reset_password` |
| `generateResetLinkAction` | `system.users.reset_password` |

### Role administration — `src/modules/identity/actions/role-actions.ts`

| Action | Permission |
|---|---|
| `createRoleAction` | `system.roles.create` |
| `updateRoleAction` | `system.roles.update` |
| `setRolePermissionsAction` | `system.roles.assign_permissions` |
| `deleteRoleAction` | `system.roles.delete` |

## Permission catalog (16)

| Module | Codes |
|---|---|
| dashboard | `dashboard.view` |
| profile | `profile.view`, `profile.update` |
| system.users | `system.users.read`, `.create`, `.update`, `.assign_roles`, `.reset_password` |
| system.roles | `system.roles.read`, `.create`, `.update`, `.assign_permissions`, `.delete` |
| system.audit | `system.audit.read` |
| system.login_history | `system.login_history.read` |
| system.health | `system.health.read` |

## Roles เริ่มต้น (8)

`SUPER_ADMIN` (all), `DIRECTOR`, `DEPUTY_DIRECTOR`, `DEPARTMENT_HEAD`,
`TEAM_LEADER`, `STAFF`, `AUDITOR`, `SERVICE_USER`

- `SUPER_ADMIN` ต้องมีสิทธิ์ครบและแก้ไขไม่ได้
- ระบบป้องกันการถอด/ปิด SUPER_ADMIN คนสุดท้าย
- การเปลี่ยนสิทธิ์บทบาทจะเพิ่ม `session_version` ของผู้ใช้ในบทบาทนั้น
  (ต้อง login ใหม่)

## Data scope

`ALL` ⊃ `DEPARTMENT` ⊃ `TEAM` ⊃ `SELF`

- กำหนดต่อ role assignment (`user_roles.scope`)
- effective scope = ค่ากว้างที่สุดของผู้ใช้
- การกรองข้อมูลตาม scope จะเริ่มบังคับใช้เมื่อมีตารางองค์กร (Phase 3)
