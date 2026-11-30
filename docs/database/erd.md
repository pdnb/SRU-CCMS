# Database ERD — SRU-CCMS

> เอกสารนี้อัปเดตตาม Phase ที่ implement จริง
> ปัจจุบัน: **Phase 8** — เพิ่มการแจ้งเตือน คิวอีเมล และโทเค็น API

## Phase 1 — Implemented

```mermaid
erDiagram
    system_settings {
        uuid id PK "uuid(7)"
        text key UK "unique setting key"
        jsonb value "configuration value"
        text description
        boolean is_public "safe to expose in shell"
        timestamptz created_at
        timestamptz updated_at
    }
```

### Columns

| Column | Type | Constraints | หมายเหตุ |
|---|---|---|---|
| `id` | UUID | PK | สร้างด้วย `uuid(7)` (time-ordered) |
| `key` | TEXT | UNIQUE, NOT NULL | เช่น `organization.name` |
| `value` | JSONB | NOT NULL | ใช้ JSONB เฉพาะ configuration |
| `description` | TEXT | NULL | คำอธิบายสำหรับผู้ดูแล |
| `is_public` | BOOLEAN | NOT NULL, default false | อนุญาตให้ render ใน shell |
| `created_at` | TIMESTAMPTZ(3) | NOT NULL, default now() | UTC |
| `updated_at` | TIMESTAMPTZ(3) | NOT NULL | UTC |

## Phase 2 — Implemented (Identity & RBAC)

```mermaid
erDiagram
    users ||--o| user_profiles : has
    users ||--o{ auth_accounts : links
    users ||--o{ user_roles : assigned
    users ||--o{ user_roles : "assigned_by (nullable)"
    roles ||--o{ user_roles : grants
    roles ||--o{ role_permissions : includes
    permissions ||--o{ role_permissions : granted_to
    users ||--o{ login_history : attempts
    users ||--o{ audit_logs : performs
    users ||--o{ password_reset_tokens : requests

    users {
        uuid id PK "uuid(7)"
        varchar username UK "lowercase, nullable"
        varchar email UK "lowercase, nullable"
        varchar password_hash "Argon2id, nullable (Google-only)"
        user_status status "ACTIVE / INACTIVE"
        timestamptz email_verified_at
        boolean must_change_password
        timestamptz password_changed_at
        int failed_login_attempts
        timestamptz locked_until
        timestamptz last_login_at
        int session_version "JWT revocation counter"
        timestamptz created_at
        timestamptz updated_at
    }

    user_profiles {
        uuid id PK
        uuid user_id UK FK
        varchar display_name
        varchar first_name
        varchar last_name
        varchar phone
        varchar position_title
        varchar avatar_url
        varchar locale "default th-TH"
        timestamptz created_at
        timestamptz updated_at
    }

    auth_accounts {
        uuid id PK
        uuid user_id FK
        varchar provider "google"
        varchar provider_account_id
        varchar email
        boolean email_verified
        timestamptz last_login_at
        timestamptz created_at
        timestamptz updated_at
    }

    roles {
        uuid id PK
        varchar code UK "เช่น SUPER_ADMIN"
        varchar name
        varchar description
        boolean is_system "ห้ามลบ"
        timestamptz created_at
        timestamptz updated_at
    }

    permissions {
        uuid id PK
        varchar code UK "module.resource.action"
        varchar name
        varchar description
        varchar module
        varchar action
        timestamptz created_at
        timestamptz updated_at
    }

    role_permissions {
        uuid role_id PK,FK
        uuid permission_id PK,FK
    }

    user_roles {
        uuid user_id PK,FK
        uuid role_id PK,FK
        data_scope scope "ALL/DEPARTMENT/TEAM/SELF"
        uuid assigned_by_id FK "nullable"
        timestamptz assigned_at
    }

    login_history {
        uuid id PK
        uuid user_id FK "nullable"
        varchar username_attempted
        varchar provider "credentials/google"
        boolean success
        varchar failure_reason
        varchar ip_address
        varchar user_agent
        timestamptz created_at
    }

    audit_logs {
        uuid id PK
        uuid actor_user_id FK "nullable"
        varchar action
        varchar entity_type
        varchar entity_id
        jsonb changes
        jsonb metadata
        varchar ip_address
        varchar user_agent
        timestamptz created_at
    }

    password_reset_tokens {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK "SHA-256 hex"
        timestamptz expires_at
        timestamptz used_at
        varchar requested_ip
        timestamptz created_at
    }
```

### หมายเหตุสำคัญ

- `users` ต้องมี `username` หรือ `email` อย่างน้อยหนึ่งอย่าง (check constraint)
- `username`/`email` เก็บตัวพิมพ์เล็กเท่านั้น (check constraint + normalize ที่ application)
- `auth_accounts` unique ที่ `(provider, provider_account_id)` และ `(user_id, provider)`
- `user_roles` เป็น composite PK `(user_id, role_id)`; 1 ผู้ใช้มีหลายบทบาทได้
- `scope` ต่อ role assignment; effective scope = ค่ากว้างที่สุด (ดู `src/modules/identity/permissions.ts`)
- `session_version` ใช้ revoke JWT ทั้งหมดของผู้ใช้ (เพิ่มค่าเมื่อเปลี่ยนรหัส/สิทธิ์/ปิดบัญชี)
- `password_reset_tokens` เก็บเฉพาะ hash; token ดิบไม่ถูกเก็บหรือ log ใน production
- `login_history.user_id` และ `audit_logs.actor_user_id` เป็น `ON DELETE SET NULL`
  เพื่อรักษาประวัติแม้ลบผู้ใช้ (ระบบใช้การปิดใช้งานแทนการลบ)

## Phase 3 — Implemented (Organization & core master data)

```mermaid
erDiagram
    departments ||--o{ departments : "parent of"
    departments ||--o{ teams : owns
    departments ||--o{ personnel_assignments : hosts
    positions ||--o{ personnel_assignments : held_as
    personnel ||--o{ personnel_assignments : history
    personnel ||--o{ team_members : history
    teams ||--o{ team_members : history
    users |o--o| personnel : "mapped to"
    master_data_categories ||--o{ master_data_items : contains

    departments {
        uuid id PK
        varchar code UK
        varchar name
        varchar short_name
        varchar description
        uuid parent_id FK "nullable"
        int sort_order
        boolean is_active
    }
    positions {
        uuid id PK
        varchar code UK
        varchar name
        int level
        boolean is_active
    }
    teams {
        uuid id PK
        uuid department_id FK
        varchar code UK
        varchar name
        boolean is_active
    }
    personnel {
        uuid id PK
        varchar employee_code UK
        uuid user_id UK "nullable"
        varchar first_name
        varchar last_name
        varchar display_name
        varchar email UK "nullable"
        varchar phone
        personnel_status status "ACTIVE / INACTIVE / RETIRED"
        date hired_at
        date ended_at
    }
    personnel_assignments {
        uuid id PK
        uuid personnel_id FK
        uuid department_id FK
        uuid position_id FK "nullable"
        date start_date
        date end_date "NULL = current"
        varchar note
    }
    team_members {
        uuid id PK
        uuid team_id FK
        uuid personnel_id FK
        team_member_role role "LEADER / MEMBER"
        date start_date
        date end_date "NULL = current"
    }
    fiscal_years {
        uuid id PK
        int year UK "พ.ศ. ที่สิ้นสุด"
        date start_date
        date end_date
        boolean is_current
        boolean is_closed
    }
    master_data_categories {
        uuid id PK
        varchar code UK
        varchar name
        boolean is_system
    }
    master_data_items {
        uuid id PK
        uuid category_id FK
        varchar code "unique per category"
        varchar label
        varchar value
        int sort_order
        boolean is_active
        jsonb metadata
    }
```

ทุกตารางมี `created_at` และ `updated_at` แบบ `TIMESTAMPTZ(3)`

### ข้อรับประกันระดับฐานข้อมูล

| กติกา | กลไก |
|---|---|
| บุคลากรหนึ่งคนมีตำแหน่งปัจจุบันได้หนึ่งแถว | partial unique index |
| สมาชิกปัจจุบันไม่ซ้ำในทีมเดียวกัน และทีมมีหัวหน้าปัจจุบันได้หนึ่งคน | partial unique index |
| ช่วงตำแหน่ง ช่วงสมาชิก และช่วงหัวหน้าทีมไม่ซ้อนกัน | exclusion constraint (`btree_gist`) |
| ลบทีม/บุคลากรแล้วประวัติไม่หายตาม | FK `ON DELETE RESTRICT` |
| ปีงบประมาณ N คือ 1 ต.ค. (N-544) ถึง 30 ก.ย. (N-543) | check constraint |
| ปีปัจจุบันมีได้ปีเดียว และต้องยังไม่ปิด | partial unique index + check |
| รหัสและลำดับวันที่ถูกรูปแบบ, หน่วยงานไม่เป็นแม่ของตัวเอง | check constraint |

การกัน cycle หลายชั้นทำใน service ภายใต้ advisory lock (`pg_advisory_xact_lock`)

## Phase 4 — Implemented (Work management)

```mermaid
erDiagram
    fiscal_years ||--o{ work_plans : scopes
    departments ||--o{ work_plans : owns
    departments ||--o{ projects : owns
    departments ||--o{ tasks : responsible
    teams ||--o{ tasks : "performs (nullable)"
    work_plans ||--o{ projects : "groups (nullable)"
    projects ||--o{ tasks : "contains (nullable)"
    personnel ||--o{ projects : "manages (nullable)"
    approval_workflows ||--o{ approval_workflow_steps : defines
    roles ||--o{ approval_workflow_steps : "approves (ROLE step)"
    approval_workflows ||--o{ tasks : selected_by
    tasks ||--o{ task_assignees : assigned
    personnel ||--o{ task_assignees : performs
    tasks ||--o{ task_dependencies : waits_for
    tasks ||--o{ task_status_history : transitions
    tasks ||--o{ task_updates : progress
    tasks ||--o{ task_comments : discussion
    tasks ||--o{ task_approvals : reviewed
    tasks ||--o{ attachments : evidence

    work_plans {
        uuid id PK
        varchar code UK
        varchar name
        uuid fiscal_year_id FK
        uuid department_id FK
        work_plan_status status
    }
    projects {
        uuid id PK
        varchar code UK
        uuid work_plan_id FK
        uuid department_id FK
        uuid manager_personnel_id FK
        project_status status
        date start_date
        date end_date
    }
    tasks {
        uuid id PK
        varchar task_no UK "TSK-<BE fiscal year>-<seq>"
        varchar title
        uuid department_id FK
        uuid team_id FK
        uuid project_id FK
        uuid approval_workflow_id FK
        task_priority priority
        task_status status
        int progress "0-100"
        date start_date
        date due_date
        int min_evidence_count
        int submission_round
        uuid created_by_id FK
        uuid completed_by_id FK
        timestamptz completed_at
        timestamptz cancelled_at
    }
    task_number_sequences {
        int fiscal_year PK
        int last_value
    }
    task_assignees {
        uuid id PK
        uuid task_id FK
        uuid personnel_id FK
        boolean is_primary
        uuid assigned_by_id FK
        timestamptz assigned_at
        uuid removed_by_id FK
        timestamptz removed_at "null = current"
    }
    task_dependencies {
        uuid task_id PK
        uuid depends_on_task_id PK
    }
    task_status_history {
        uuid id PK
        uuid task_id FK
        task_status from_status
        task_status to_status
        uuid actor_id FK
        varchar note
        timestamptz created_at
    }
    task_updates {
        uuid id PK
        uuid task_id FK
        uuid author_id FK
        int progress_before
        int progress_after
        varchar note
    }
    task_comments {
        uuid id PK
        uuid task_id FK
        uuid author_id FK
        varchar body
    }
    task_approvals {
        uuid id PK
        uuid task_id FK
        int round
        int step_order
        varchar step_name "snapshot"
        approver_type approver_type
        varchar role_code "snapshot"
        approval_status status
        uuid submitted_by_id FK
        uuid decided_by_id FK
        timestamptz decided_at
        varchar comment
    }
    approval_workflows {
        uuid id PK
        varchar code UK
        boolean is_active
        boolean is_default
    }
    approval_workflow_steps {
        uuid id PK
        uuid workflow_id FK
        int step_order "1-5"
        approver_type approver_type
        uuid role_id FK
    }
    attachments {
        uuid id PK
        uuid task_id FK
        attachment_kind kind
        varchar original_name
        varchar storage_key UK "random"
        varchar mime_type
        int size_bytes
        char sha256
        uuid uploaded_by_id FK
        uuid deleted_by_id FK
        timestamptz deleted_at "soft delete"
    }
```

คอลัมน์เวลา `created_at`/`updated_at` ละไว้ในแผนภาพ

| กติกา | กลไกในฐานข้อมูล |
|---|---|
| ผู้รับผิดชอบหลักปัจจุบันหนึ่งคน และไม่มอบหมายคนเดิมซ้ำ | partial unique index |
| ความคืบหน้า 0–100, ช่วงวันที่, หลักฐานขั้นต่ำ 0–20 | check constraint |
| COMPLETED ต้องมีผู้ตรวจรับและเวลา และกลับกัน (CANCELLED เช่นกัน) | check constraint |
| งานไม่ขึ้นกับตัวเอง | check constraint (cycle หลายชั้นกันใน service ใต้ advisory lock) |
| ประวัติสถานะ ความคืบหน้า และความคิดเห็นแก้/ลบไม่ได้ | trigger |
| ผลอนุมัติแก้ได้เฉพาะแถว PENDING และลบไม่ได้ | trigger |
| อนุมัติต้องมีผู้อนุมัติและเวลา; ส่งกลับต้องมีความเห็น | check constraint |
| ขั้นแบบ ROLE ต้องระบุบทบาท | check constraint |
| workflow ค่าเริ่มต้นมีหนึ่งเดียวและต้องเปิดใช้งาน | partial unique index + check |
| FK ของข้อมูลงานและประวัติ | `ON DELETE RESTRICT` (ยกเว้นขั้นของ workflow) |

> `TRUNCATE` ไม่ถูก trigger ระดับแถวกัน ใน production ให้บัญชีฐานข้อมูลของแอป
> ไม่มีสิทธิ์ `TRUNCATE` (งาน Phase 9)

## Phase 5 — Implemented (IT service, assets, laboratories, infrastructure)

แสดงความสัมพันธ์หลัก คอลัมน์ทั้งหมดดูที่ `prisma/schema.prisma`
ความสัมพันธ์ไปยัง `users` (ผู้ทำรายการ) ละไว้เพื่อให้อ่านง่าย

```mermaid
erDiagram
  departments ||--o{ ticket_categories : "handles"
  ticket_categories ||--o{ tickets : "classifies"
  ticket_categories |o--o{ sla_policies : "overrides"
  sla_policies |o--o{ tickets : "snapshot"
  tickets ||--o{ ticket_assignments : "assigned"
  tickets ||--o{ ticket_histories : "history"
  tickets ||--o{ ticket_comments : "comments"
  tickets ||--o{ ticket_attachments : "files"
  personnel ||--o{ ticket_assignments : "works"
  assets |o--o{ tickets : "reported on"

  asset_categories ||--o{ assets : "classifies"
  asset_locations |o--o{ assets : "located"
  departments ||--o{ assets : "owns"
  personnel |o--o{ assets : "holds"
  assets ||--o{ asset_transfers : "custody"
  assets ||--o{ asset_status_history : "status"
  assets ||--o{ asset_maintenance : "work"
  tickets |o--o{ asset_maintenance : "triggers"

  asset_locations ||--o| laboratories : "room"
  laboratories ||--o{ lab_devices : "installs"
  assets ||--o{ lab_devices : "as device"
  laboratories ||--o{ lab_inspections : "inspected"
  laboratories ||--o{ lab_usages : "used"

  departments ||--o{ infrastructure_systems : "owns"
  assets |o--o| infrastructure_systems : "hardware"
  infrastructure_systems |o--o{ infrastructure_systems : "hosts"
  departments ||--o{ ip_subnets : "owns"
  ip_subnets ||--o{ ip_addresses : "allocates"
  infrastructure_systems |o--o{ ip_addresses : "uses"
  infrastructure_systems ||--o{ infrastructure_incidents : "affected"
  tickets |o--o{ infrastructure_incidents : "related"
  infrastructure_incidents ||--o{ infrastructure_incident_updates : "timeline"
  infrastructure_systems ||--o{ infrastructure_maintenance : "work"
  infrastructure_incidents |o--o{ infrastructure_maintenance : "follow up"

  document_number_sequences {
    string prefix PK
    int fiscal_year PK
    int last_value
  }
```

ตารางเพิ่มจาก Master Prompt: `ticket_comments`, `ticket_attachments`,
`asset_status_history`, `lab_usages`, `ip_subnets`, `ip_addresses`,
`infrastructure_incident_updates`, `document_number_sequences`

### ข้อรับประกันระดับฐานข้อมูล

- unique: เลขที่ ticket/incident, รหัสทรัพย์สิน, หมายเลขครุภัณฑ์, (ผู้ผลิต, serial)
- หนึ่งรายการที่ยังเปิด: ผู้รับผิดชอบ ticket, งานซ่อมแบบนำออกจากใช้งาน, เครื่องในห้อง,
  ตำแหน่งในห้อง, IP ที่ใช้อยู่, นโยบาย SLA ต่อความสำคัญ/หมวด
- exclusion: เวลาใช้ห้องห้ามซ้อน, CIDR ห้ามซ้อน
- trigger: รหัสทรัพย์สินแก้ไม่ได้, IP ต้องอยู่ในเครือข่าย, ประวัติ append-only,
  ticket/incident/งานบำรุงรักษาที่สิ้นสุดแล้วแก้และลบไม่ได้

## Phase 6 — Implemented (Project planning, budget, personnel workload)

`projects` ของ Phase 4 ได้คอลัมน์ `objective` เพิ่ม

```mermaid
erDiagram
    projects ||--o{ project_milestones : plans
    projects ||--o| project_results : "has result"
    projects ||--o{ budget_items : "funded by"
    fiscal_years ||--o{ budget_plans : covers
    departments ||--o{ budget_plans : owns
    budget_plans ||--o{ budget_items : contains
    budget_categories ||--o{ budget_items : classifies
    budget_items ||--o{ budget_transactions : ledger
    budget_transactions ||--o| budget_transactions : "reversed by"

    budget_plans {
        uuid id PK
        text code UK
        uuid fiscal_year_id FK
        uuid department_id FK
        enum funding_source "GOVERNMENT REVENUE OTHER"
        text funding_source_name "required when OTHER"
        numeric total_amount "NUMERIC(14,2) > 0"
        enum status "DRAFT ACTIVE CLOSED CANCELLED"
    }
    budget_items {
        uuid id PK
        uuid plan_id FK
        uuid category_id FK
        uuid project_id FK "nullable"
        text name "unique per plan"
        numeric allocated_amount "maintained by ledger trigger"
        numeric spent_amount "0 <= spent <= allocated"
    }
    budget_transactions {
        uuid id PK
        uuid item_id FK
        enum type "ALLOCATION REDUCTION TRANSFER_IN TRANSFER_OUT EXPENDITURE REVERSAL"
        numeric amount "> 0"
        date transaction_date
        text document_no "required for EXPENDITURE"
        uuid transfer_id "pairs the two legs"
        uuid reverses_id FK "unique"
        uuid created_by_id FK
    }
```

```mermaid
erDiagram
    workload_categories ||--o{ workload_groups : contains
    workload_groups ||--o{ workload_items : contains
    fiscal_years ||--o{ workload_periods : contains
    workload_periods ||--o{ workload_records : collects
    workload_items ||--o{ workload_records : classifies
    personnel ||--o{ workload_records : performs
    departments ||--o{ workload_records : "unit on activity date"
    workload_records ||--o{ workload_evidences : supports
    workload_records ||--o{ workload_approvals : "one per submission"

    workload_items {
        uuid id PK
        uuid group_id FK
        text code UK
        text unit_name
        numeric score_per_unit "NUMERIC(8,2)"
        int min_evidence_count "0-10"
        boolean is_active
    }
    workload_periods {
        uuid id PK
        text code UK
        uuid fiscal_year_id FK
        date start_date
        date end_date
        enum status "DRAFT OPEN CLOSED"
    }
    workload_records {
        uuid id PK
        uuid period_id FK
        uuid personnel_id FK
        uuid item_id FK
        uuid department_id FK
        date activity_date
        numeric quantity "> 0"
        text item_name "snapshot with category, group, unit"
        numeric score_per_unit "snapshot"
        numeric total_score "round(quantity * score, 2)"
        enum status "DRAFT SUBMITTED RETURNED VERIFIED REJECTED CANCELLED"
        int submission_round
    }
    workload_approvals {
        uuid id PK
        uuid record_id FK
        int round "unique per record"
        enum status "PENDING VERIFIED RETURNED REJECTED"
        uuid submitted_by_id FK
        uuid decided_by_id FK "must differ from submitter"
        numeric total_score "claim of this round"
        int evidence_count
        text comment "required when RETURNED or REJECTED"
    }
    workload_evidences {
        uuid id PK
        uuid record_id FK
        text storage_key UK
        text sha256
        timestamptz deleted_at "soft delete only"
    }
```

### ข้อรับประกันระดับฐานข้อมูล

| กติกา | กลไก |
|---|---|
| ยอดของรายการงบเปลี่ยนได้จากสมุดรายการเท่านั้น | trigger `budget_items_guard`, `budget_transactions_apply` |
| `0 ≤ เบิกจ่าย ≤ จัดสรร` | check `budget_items_balance` |
| จัดสรรรวมไม่เกินวงเงิน และลดวงเงินต่ำกว่ายอดจัดสรรไม่ได้ | trigger พร้อมล็อกแถวแผน |
| เบิกจ่ายเฉพาะแผน ACTIVE; แผนที่มียอดเบิกยกเลิกไม่ได้ | trigger |
| สมุดรายการแก้/ลบไม่ได้ | trigger append-only |
| โอนต้องมีสองขาเท่ากันในแผนเดียว | deferred constraint trigger |
| การยกเลิกต้องตรงกับรายการเบิกเดิมเต็มจำนวน และครั้งเดียว | trigger + unique `reverses_id` |
| คะแนนตรงตามสูตร | check `workload_records_score` |
| บันทึกที่สิ้นสุดแล้วแก้ไม่ได้ และไม่มีการลบบันทึก | trigger `workload_records_immutable` |
| ผลตรวจที่ตัดสินแล้วแก้/ลบไม่ได้; หนึ่งบันทึกมีรอตรวจได้หนึ่งรายการ | trigger + partial unique index |
| ผู้ส่งตรวจตัดสินเองไม่ได้ | check `workload_approvals_not_self` |
| หลักฐานเปลี่ยนได้เฉพาะ DRAFT/RETURNED และทำได้เพียง soft delete | trigger `workload_evidences_guard` |

## Phase 7 — Implemented (Calendar, preventive maintenance, KPI)

กติกา: [ADR-0009](../architecture/adr/0009-calendar-kpi-reporting.md)
รายงานและแดชบอร์ดไม่มีตารางของตัวเอง คำนวณจากระเบียนของโมดูลเดิมทุกครั้ง

```mermaid
erDiagram
    departments |o--o{ calendar_events : "audience"
    personnel ||--o{ duty_schedules : "on duty"
    departments ||--o{ duty_schedules : "unit when rostered"
    assets |o--o{ maintenance_schedules : "maintains"
    infrastructure_systems |o--o{ maintenance_schedules : "maintains"
    personnel |o--o{ maintenance_schedules : "assignee"
    maintenance_schedules ||--o{ maintenance_schedule_records : "closed occurrences"
    asset_maintenance |o--o| maintenance_schedule_records : "work done"
    infrastructure_maintenance |o--o| maintenance_schedule_records : "work done"

    fiscal_years ||--o{ kpi_periods : contains
    kpi_categories ||--o{ kpi_definitions : groups
    kpi_definitions ||--o{ kpi_targets : "targeted by"
    kpi_periods ||--o{ kpi_targets : "in period"
    departments |o--o{ kpi_targets : "unit (null = organisation)"
    kpi_targets ||--o| kpi_reports : "result"

    calendar_events {
        uuid id PK
        enum category
        enum visibility "ORGANIZATION | DEPARTMENT"
        uuid department_id FK "only for DEPARTMENT"
        timestamptz starts_at
        timestamptz ends_at "exclusive"
        boolean all_day
        enum status "SCHEDULED | CANCELLED"
    }
    duty_schedules {
        uuid id PK
        uuid personnel_id FK
        uuid department_id FK
        enum type
        timestamptz starts_at
        timestamptz ends_at "max 24 hours"
        enum status
    }
    maintenance_schedules {
        uuid id PK
        text schedule_no UK "PM-<BE>-NNNNNN"
        uuid asset_id FK "exactly one of asset or system"
        uuid system_id FK
        int interval_value
        enum interval_unit "DAY WEEK MONTH YEAR"
        date first_due_date
        date end_date
    }
    maintenance_schedule_records {
        uuid id PK
        uuid schedule_id FK
        date due_date "unique with schedule_id"
        enum status "COMPLETED | SKIPPED"
        date completed_on
        text result
        uuid asset_maintenance_id FK
        uuid system_maintenance_id FK
    }
    kpi_definitions {
        uuid id PK
        text code UK
        enum direction "HIGHER | LOWER is better"
        enum data_source "MANUAL or automatic"
    }
    kpi_periods {
        uuid id PK
        text code UK
        uuid fiscal_year_id FK
        date start_date
        date end_date
        enum status "DRAFT OPEN CLOSED"
    }
    kpi_targets {
        uuid id PK
        uuid definition_id FK
        uuid period_id FK
        uuid department_id FK "null = organisation"
        numeric target_value "14,2"
        numeric warning_value "14,2"
    }
    kpi_reports {
        uuid id PK
        uuid target_id FK, UK
        enum status "DRAFT | CONFIRMED"
        numeric actual_value "14,2"
        int numerator
        int denominator
        timestamptz confirmed_at
    }
```

### กติกาที่ฐานข้อมูลบังคับ

| กติกา | กลไก |
|---|---|
| เวรของคนเดียวกันไม่ซ้อนเวลา และยาวไม่เกิน 24 ชั่วโมง | exclusion constraint (เฉพาะ `SCHEDULED`), check |
| กิจกรรม/เวรที่ยกเลิกต้องมีเหตุผล และแก้/ลบไม่ได้ | check, trigger |
| แผนบำรุงรักษามีเป้าหมายหนึ่งเดียว; มีประวัติแล้วเปลี่ยนรอบไม่ได้; ลบไม่ได้ | check, trigger |
| ปิดรอบบำรุงรักษาได้ครั้งเดียว และประวัติเป็น append-only | unique, trigger |
| เป้า KPI ไม่ซ้ำ (รวมเป้าระดับองค์กร) | unique + partial unique index |
| ผล KPI ที่ยืนยันแล้วเปลี่ยนค่าไม่ได้ ยกเว้นเปิดกลับเป็นร่าง; เป้าของผลนั้นถูกตรึง | trigger |
| ตัวชี้วัดที่มีเป้าแล้วเปลี่ยนทิศทาง/แหล่งข้อมูลไม่ได้ | trigger |

## Phase 8 — Implemented (Notifications and integration)

```mermaid
erDiagram
    users ||--o{ notifications : receives
    notifications ||--o| notification_deliveries : "emailed by"
    users ||--o{ notification_preferences : chooses
    users ||--o{ api_tokens : "acts as"

    notifications {
        uuid id PK
        uuid user_id FK
        notification_type type
        notification_category category
        varchar title
        varchar body
        varchar link_path "internal path only"
        varchar entity_type
        uuid entity_id
        varchar dedupe_key UK "reminders"
        timestamptz read_at
        timestamptz created_at
    }
    notification_deliveries {
        uuid id PK
        uuid notification_id FK,UK
        delivery_status status
        int attempts
        timestamptz next_attempt_at
        timestamptz locked_at
        timestamptz sent_at
        varchar last_error
    }
    notification_preferences {
        uuid user_id PK,FK
        notification_category category PK
        boolean email_enabled
    }
    api_tokens {
        uuid id PK
        uuid user_id FK "owner"
        char token_hash UK "SHA-256"
        varchar prefix
        varchar_array scopes
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz last_used_at
    }
```

กติกาในฐานข้อมูล (`20261130010100_phase8_notifications_integrity`):

- ลิงก์ต้องเป็น path ภายใน; แก้ได้เฉพาะ `read_at`
- `SENT` ต้องมีเวลาส่ง; `SENDING` ต้องมีเวลาที่ claim; จำนวนครั้งไม่ติดลบ
- scope ของโทเค็นอยู่ในรายการที่กำหนด อายุไม่เกิน 366 วัน แก้สิทธิ์หรือวันหมดอายุไม่ได้
  และเพิกถอนแล้วคืนไม่ได้
- การตั้งค่าการแจ้งเตือนเก็บใน `system_settings` (key `notifications`)

## Planned domain model (Conceptual)

```mermaid
erDiagram
    departments ||--o{ teams : contains
    departments ||--o{ positions : defines
    users ||--o{ user_profiles : has
    users ||--o{ auth_accounts : links
    users ||--o{ user_roles : assigned
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : included
    teams ||--o{ team_members : has
    users ||--o{ team_members : joins

    work_plans ||--o{ projects : groups
    projects ||--o{ tasks : contains
    tasks ||--o{ task_assignees : assigned
    tasks ||--o{ task_comments : has
    tasks ||--o{ task_updates : logs
    tasks ||--o{ task_approvals : reviewed
    tasks ||--o{ attachments : evidence

    ticket_categories ||--o{ tickets : classifies
    sla_policies ||--o{ tickets : applies
    tickets ||--o{ ticket_assignments : assigned
    tickets ||--o{ ticket_histories : logs

    asset_categories ||--o{ assets : classifies
    asset_locations ||--o{ assets : located
    assets ||--o{ asset_transfers : moved
    assets ||--o{ asset_maintenance : maintained

    laboratories ||--o{ lab_devices : contains
    laboratories ||--o{ lab_inspections : inspected

    infrastructure_systems ||--o{ infrastructure_incidents : incidents
    infrastructure_systems ||--o{ infrastructure_maintenance : maintenance

    budget_plans ||--o{ budget_items : contains
    budget_items ||--o{ budget_transactions : spends

    workload_periods ||--o{ workload_records : evaluates
    workload_categories ||--o{ workload_groups : groups
    workload_groups ||--o{ workload_items : contains
    workload_records ||--o{ workload_evidences : evidence
    workload_records ||--o{ workload_approvals : verified

    kpi_periods ||--o{ kpi_targets : targets
    kpi_definitions ||--o{ kpi_targets : defines
    kpi_periods ||--o{ kpi_reports : reports

    calendar_events ||--o{ duty_schedules : duty
    maintenance_schedules ||--o{ maintenance_history : history

    users ||--o{ notifications : receives
    users ||--o{ audit_logs : performs
    users ||--o{ login_history : logs
```

> แผนภาพนี้เป็น conceptual model สำหรับวางทิศทางเท่านั้น
> ตาราง/คอลัมน์จริงจะถูกสร้างพร้อม migration ใน Phase ที่เกี่ยวข้อง

## Domain tables by phase

| Phase | Tables |
|---|---|
| 1 | `system_settings` |
| 2 | `users`, `user_profiles`, `auth_accounts`, `roles`, `permissions`, `role_permissions`, `user_roles`, `login_history`, `audit_logs`, `password_reset_tokens` |
| 3 | `departments`, `positions`, `teams`, `personnel`, `personnel_assignments`, `team_members`, `fiscal_years`, `master_data_categories`, `master_data_items` |
| 4 | `work_plans`, `projects`, `tasks`, `task_assignees`, `task_comments`, `task_updates`, `task_approvals`, `attachments`, `task_status_history`, `task_dependencies`, `task_number_sequences`, `approval_workflows`, `approval_workflow_steps` |
| 5 | `tickets`, `ticket_categories`, `ticket_assignments`, `ticket_histories`, `ticket_comments`, `ticket_attachments`, `sla_policies`, `assets`, `asset_categories`, `asset_locations`, `asset_transfers`, `asset_status_history`, `asset_maintenance`, `laboratories`, `lab_devices`, `lab_inspections`, `lab_usages`, `infrastructure_systems`, `ip_subnets`, `ip_addresses`, `infrastructure_incidents`, `infrastructure_incident_updates`, `infrastructure_maintenance`, `document_number_sequences` |
| 6 | `project_milestones`, `project_results`, `budget_categories`, `budget_plans`, `budget_items`, `budget_transactions`, `workload_categories`, `workload_groups`, `workload_items`, `workload_periods`, `workload_records`, `workload_evidences`, `workload_approvals` |
| 7 | `calendar_events`, `duty_schedules`, `maintenance_schedules`, `maintenance_schedule_records`, `kpi_categories`, `kpi_definitions`, `kpi_periods`, `kpi_targets`, `kpi_reports` |
| 8 | `notifications`, `notification_deliveries`, `notification_preferences`, `api_tokens` (job อยู่ใน Redis ไม่มีตาราง `jobs`) |

## Conventions

- UUID primary keys (`uuid(7)`), FK เป็น UUID
- Timestamps ทั้งหมด `TIMESTAMPTZ(3)` (UTC)
- เงินใช้ `NUMERIC(14,2)`
- เพิ่ม index สำหรับ FK และคอลัมน์ที่ filter/sort บ่อย
- ใช้ check constraint สำหรับ enum/ช่วงค่าที่ DB รองรับ
- Soft delete (`deleted_at`) เฉพาะตารางที่ต้องการเก็บประวัติ — ตัดสินเป็นรายตาราง
