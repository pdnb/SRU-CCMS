# Server Actions และสิทธิ์ — Phase 3 (Organization & Core Management)

Phase 3 **ไม่เพิ่ม Route Handler** หน้าเว็บอ่านข้อมูลผ่าน Server Component → service
และแก้ข้อมูลผ่าน Server Action ซึ่งตรวจ permission กับฐานข้อมูลก่อนเสมอ
กติกา data scope ดู [ADR-0005](../architecture/adr/0005-organization-scope-and-history.md)

## หน้าและ permission

| Path | อ่าน | สร้าง (`/new`) |
|---|---|---|
| `/organization/departments` | `organization.departments.read` | `organization.departments.create` |
| `/organization/positions` | `organization.positions.read` | `organization.positions.create` |
| `/organization/teams` | `organization.teams.read` | `organization.teams.create` |
| `/organization/personnel` | `organization.personnel.read` | `organization.personnel.create` |
| `/system/fiscal-years` | `system.fiscal_years.read` | ฟอร์มในหน้า (`.manage`) |
| `/system/master-data` | `system.master_data.read` | ฟอร์มในหน้า (`.manage`) |

## Server Actions

| Action | Permission |
|---|---|
| `create/update/deleteDepartmentAction` | `organization.departments.create/update/delete` |
| `create/update/deletePositionAction` | `organization.positions.create/update/delete` |
| `create/update/deleteTeamAction` | `organization.teams.create/update/delete` |
| `addTeamMemberAction`, `endTeamMemberAction` | `organization.teams.manage_members` |
| `createPersonnelAction` | `organization.personnel.create` |
| `updatePersonnelAction`, `linkPersonnelUserAction` | `organization.personnel.update` |
| `assignPersonnelAction` | `organization.personnel.assign` |
| `setPersonnelStatusAction` | `organization.personnel.deactivate` |
| `createFiscalYear`, `setCurrentFiscalYear`, `setFiscalYearClosed` (`*Action`) | `system.fiscal_years.manage` |
| `create/update/deleteCategoryAction`, `create/update/deleteItemAction` | `system.master_data.manage` |

ผลลัพธ์เป็น `ActionState` (`status`, `message`) หรือ redirect เมื่อสร้าง/ลบสำเร็จ

## บทบาทเริ่มต้น

| บทบาท | สิทธิ์องค์กร |
|---|---|
| SUPER_ADMIN | ทั้งหมด |
| DIRECTOR, DEPUTY_DIRECTOR, AUDITOR | อ่านอย่างเดียว |
| DEPARTMENT_HEAD | อ่าน, แก้ทีมและสมาชิก, แก้บุคลากรและมอบหมาย |
| TEAM_LEADER | อ่าน, จัดการสมาชิกทีม |
| STAFF, SERVICE_USER | ไม่มี |

Scope กำหนดตอนมอบบทบาทที่ `/system/users/[id]` **ค่าเริ่มต้นคือ `ALL`** ผู้ดูแลต้องเลือก
`DEPARTMENT` หรือ `TEAM` ให้หัวหน้าหน่วยงาน/หัวหน้าทีมเอง และบัญชีนั้นต้องเชื่อมกับ
ข้อมูลบุคลากรแล้ว มิฉะนั้น scope ที่แคบกว่า `ALL` จะไม่เห็นข้อมูลใด

## รหัส error หลัก

| code | ความหมาย |
|---|---|
| `OUT_OF_SCOPE` | อยู่นอก data scope |
| `DEPARTMENT_CYCLE` | โครงสร้างจะเป็นวงวน |
| `DEPARTMENT_INACTIVE`, `POSITION_INACTIVE`, `TEAM_INACTIVE` | เป้าหมายปิดใช้งานแล้ว |
| `DEPARTMENT_IN_USE`, `TEAM_HAS_MEMBERS`, `POSITION_IN_USE` | ยังมีข้อมูลผูกอยู่ |
| `DEPARTMENT_HAS_CHILDREN`, `DEPARTMENT_HAS_TEAMS`, `DEPARTMENT_HAS_HISTORY` | ลบหน่วยงานไม่ได้ |
| `PERIOD_OVERLAP`, `DATE_IN_FUTURE`, `INVALID_DATE_RANGE` | ช่วงวันที่ไม่ถูกต้อง |
| `TEAM_LEADER_EXISTS`, `ALREADY_TEAM_MEMBER`, `USER_ALREADY_LINKED` | ความสัมพันธ์ซ้ำ |
| `FISCAL_YEAR_CLOSED`, `DUPLICATE_FISCAL_YEAR` | ปีงบประมาณ |
| `MASTER_DATA_CODE_IMMUTABLE`, `MASTER_DATA_SYSTEM_CATEGORY`, `MASTER_DATA_SYSTEM_ITEM` | ข้อมูลหลักของระบบ |
