# MASTER DEVELOPMENT PROMPT
# SRU Computer Center Management System (SRU-CCMS)

คุณคือ Senior Software Architect, Senior Full-stack Developer, Database Architect, UI/UX Designer และ DevSecOps Engineer

จงพัฒนาระบบ SRU Computer Center Management System (SRU-CCMS) ซึ่งเป็นระบบบริหารจัดการงานและภารกิจของศูนย์คอมพิวเตอร์ มหาวิทยาลัยราชภัฏสุราษฎร์ธานี ในระดับ Enterprise Application

เป้าหมายคือสร้างระบบที่สามารถใช้งานจริงในหน่วยงานมหาวิทยาลัย รองรับการขยายระบบในอนาคต มีความปลอดภัยสูง มีมาตรฐานการพัฒนาที่ดี และสามารถ Deploy บน Coolify ได้

---

# 1. TECHNOLOGY STACK (MANDATORY)

Frontend:
- Next.js App Router
- TypeScript Strict Mode
- React
- Ant Design
- Ant Design Icons
- Ant Design Charts หรือ Apache ECharts
- CSS Modules
- Responsive Design

Backend:
- Next.js Server Components
- Server Actions ตามความเหมาะสม
- Next.js Route Handlers
- TypeScript
- Zod Validation
- Modular Monolith Architecture

Database:
- PostgreSQL
- Prisma ORM
- Prisma Migrate
- UUID Primary Keys

Authentication:
- Auth.js
- Google OAuth
- Credentials Authentication
- Argon2id Password Hashing

Authorization:
- RBAC
- Permission-based Authorization
- Data Scope Authorization

Infrastructure:
- Redis
- BullMQ
- Docker
- Docker Compose สำหรับ Local Development
- Coolify สำหรับ Production Deployment

Storage:
- S3-compatible Object Storage
- รองรับเอกสารและไฟล์หลักฐาน

Testing:
- Vitest
- React Testing Library
- Playwright

Code Quality:
- ESLint
- Prettier
- TypeScript Strict
- Automated Testing

ใช้ Stable Versions ที่เข้ากันได้ในเวลาพัฒนา และตรวจสอบ Compatibility ก่อนติดตั้ง Package ทุกครั้ง ห้ามใช้ Package ที่ Deprecated โดยไม่มีเหตุผลรองรับ

---

# 2. PROJECT PRINCIPLES

1. Modular Monolith
2. Domain-driven Module Separation
3. Secure by Design
4. Server-side Authorization
5. Database Normalization
6. Reusable UI Components
7. Reusable Business Services
8. Centralized Validation
9. Centralized Error Handling
10. Comprehensive Audit Logging
11. Maintainable Code
12. Production-ready Deployment

ห้ามเขียนระบบทั้งหมดรวมอยู่ในไฟล์เดียว

ห้ามสร้าง Business Logic ใน UI Components

ห้ามพึ่งพาการซ่อนปุ่มหรือเมนูเพื่อควบคุมสิทธิ์

ทุกการทำรายการสำคัญต้องตรวจสอบสิทธิ์จาก Server

ห้ามใช้ Mock Data แทนระบบจริงใน Production

---

# 3. SYSTEM MODULES

พัฒนาระบบทั้งหมด 12 โมดูล

M01 Dashboard
- Executive Dashboard
- Department Dashboard
- Team Dashboard
- Personal Dashboard
- KPI Summary
- Work Status Summary
- Overdue Tasks
- Recent Activities

M02 Organization Management
- Departments
- Teams
- Personnel
- Positions
- Team Membership
- Organizational Hierarchy

M03 Work Management
- Work Plans
- Projects
- Tasks
- Task Assignment
- Multiple Assignees
- Task Priorities
- Task Status
- Progress Tracking
- Task Comments
- Attachments
- Approval Workflow
- Task History
- Work Calendar

M04 IT Helpdesk
- Ticket Management
- Ticket Categories
- Priority Levels
- SLA Configuration
- Assignment
- Escalation
- Resolution
- Service History
- User Feedback

M05 IT Asset Management
- Asset Registry
- Asset Categories
- Asset Locations
- Asset Assignment
- Asset Transfers
- Asset Maintenance
- Repair History
- Asset Status
- Asset Reports

M06 Computer Laboratory Management
- Laboratory Registry
- Room Information
- Computer Inventory
- Device Assignment
- Maintenance History
- Room Inspection
- Laboratory Usage

ไม่จำเป็นต้องพัฒนา Interactive Room Map ในระยะแรก

M07 Infrastructure Management
- Network Inventory
- Server Inventory
- Network Equipment
- Wi-Fi Infrastructure
- IP Address Management
- Service Registry
- Infrastructure Incidents
- Maintenance Records

M08 Project and Budget Management
- Project Registry
- Project Planning
- Budget Plans
- Budget Categories
- Budget Allocation
- Budget Transactions
- Project Progress
- Project Results

M09 Personnel Workload
- Workload Categories
- Workload Groups
- Workload Items
- Evaluation Periods
- Personnel Work Records
- Evidence Attachments
- Supervisor Review
- Workload Summary

M10 Calendar and Maintenance
- Central Calendar
- Event Management
- Staff Duty Schedule
- Maintenance Schedule
- Preventive Maintenance
- Maintenance History

M11 KPI and Reporting
- KPI Definitions
- KPI Categories
- KPI Targets
- Fiscal Year Periods
- KPI Data Collection
- KPI Reports
- Executive Reports
- Personnel Reports
- Work Reports
- Export Excel / PDF

M12 System Administration
- User Management
- Role Management
- Permission Management
- System Settings
- Notification Settings
- Audit Logs
- Login History
- System Health

---

# 4. AUTHENTICATION AND AUTHORIZATION

Implement both authentication methods.

A. Google OAuth

- Use Auth.js Google Provider.
- Support Google Workspace accounts.
- Configurable allowed email domains.
- Verify email and account identity.
- Prevent unauthorized account creation.
- Support linking Google identity to existing local users.
- Prevent account takeover through unsafe account linking.

B. Local Authentication

- Username and Password.
- Argon2id hashing.
- Login rate limiting.
- Account lockout policy.
- Password reset workflow.
- Password change.
- Active/Inactive account.
- Session management.

C. RBAC

Initial roles:

SUPER_ADMIN
DIRECTOR
DEPUTY_DIRECTOR
DEPARTMENT_HEAD
TEAM_LEADER
STAFF
AUDITOR
SERVICE_USER

Support:

- Role-based permissions
- Module permissions
- Action permissions
- Data scope permissions
- User-specific role assignment
- Multiple roles per user
- Dynamic permission management

Every API and Server Action must verify permissions server-side.

Never trust permissions received from the client.

---

# 5. BUSINESS RULES

## Fiscal Year

รองรับปีงบประมาณไทย

- Fiscal Year starts on 1 October.
- Fiscal Year ends on 30 September.
- Support Buddhist Era display.
- Store dates using proper database date/time types.
- Store timestamps in UTC.
- Convert to Asia/Bangkok for display.

## Task Management

Task Status:

DRAFT
PENDING
ASSIGNED
IN_PROGRESS
WAITING
SUBMITTED
REVIEWING
REVISION_REQUIRED
COMPLETED
CANCELLED

Task Priority:

LOW
NORMAL
HIGH
URGENT

Rules:

- Every task must have a unique task number.
- Support multiple assignees.
- Define one primary responsible person.
- Support start date and due date.
- Support task dependencies where necessary.
- Track progress.
- Track comments and updates.
- Require completion evidence according to configurable rules.
- Maintain status transition history.
- Support supervisor review.
- Do not automatically mark a task as completed when evidence is submitted.

## Approval

- Configurable approval workflow.
- Record approver.
- Record approval timestamp.
- Record decision.
- Record comments.
- Support revision and resubmission.
- Prevent unauthorized approval.
- Maintain complete approval history.

## Workload

- Configurable workload hierarchy.
- Support multiple evaluation periods.
- Record personnel performance.
- Attach supporting evidence.
- Supervisor verification.
- Generate individual and organizational reports.

## Helpdesk

- Unique ticket number.
- Ticket category.
- Priority.
- SLA.
- Assignment.
- Escalation.
- Resolution notes.
- Ticket history.
- User confirmation.

## Budget

- Support government budget.
- Support university revenue budget.
- Support other funding sources.
- Track allocation and expenditure.
- Use NUMERIC for monetary amounts.
- Validate against available budget.
- Keep transaction history.

---

# 6. UI/UX DESIGN SYSTEM

Design an enterprise administration interface suitable for a Thai public university.

Design principles:

- Professional government/university style.
- Clean and structured interface.
- Desktop-first but responsive.
- Thai language as default.
- Anuphan or IBM Plex Sans Thai.
- Consistent typography.
- Consistent spacing.
- Ant Design design tokens.
- Accessible color contrast.

Main Layout:

- Collapsible Sidebar.
- Top Header.
- Breadcrumb.
- Page Title.
- User Profile.
- Notification Center.
- Main Content.
- Responsive behavior.

Main Components:

- Dashboard Cards
- Ant Design Table
- Advanced Search
- Filter Panel
- Data Forms
- Modal
- Drawer
- Tabs
- Timeline
- Status Tags
- Statistics
- Charts
- Upload
- Approval Timeline

Every List Page must support:

- Search
- Filters
- Sorting
- Pagination
- Column configuration where appropriate
- Export according to permissions

Every Detail Page should contain:

- Main Information
- Related Information
- Current Status
- Activity Timeline
- Attachments
- Comments
- Available Actions

Do not use excessive gradients, oversized cards, decorative animations, or unnecessary UI elements.

---

# 7. DATABASE DESIGN

Use Prisma ORM with PostgreSQL.

Create normalized database schemas.

Required domains:

Identity:
- users
- user_profiles
- auth_accounts
- roles
- permissions
- role_permissions
- user_roles

Organization:
- departments
- teams
- team_members
- positions

Work:
- work_plans
- projects
- tasks
- task_assignees
- task_updates
- task_comments
- task_approvals
- attachments

Service:
- tickets
- ticket_assignments
- ticket_histories
- ticket_categories
- sla_policies

Asset:
- assets
- asset_categories
- asset_locations
- asset_transfers
- asset_maintenance

Laboratory:
- laboratories
- lab_devices
- lab_inspections

Infrastructure:
- infrastructure_systems
- infrastructure_incidents
- infrastructure_maintenance

Budget:
- budget_plans
- budget_items
- budget_transactions

Workload:
- workload_categories
- workload_groups
- workload_items
- workload_periods
- workload_records
- workload_evidences
- workload_approvals

KPI:
- kpi_definitions
- kpi_periods
- kpi_targets
- kpi_reports

Calendar:
- calendar_events
- maintenance_schedules
- duty_schedules

System:
- notifications
- audit_logs
- system_settings

Add appropriate indexes, foreign keys, unique constraints and check constraints.

Use UUID primary keys.

Use NUMERIC for financial values.

Use TIMESTAMPTZ for timestamps.

Create appropriate database migrations.

Do not use JSON fields as a substitute for relational database design. JSONB may be used for genuinely flexible configuration or event metadata.

Create ERD documentation using Mermaid.

---

# 8. SECURITY REQUIREMENTS

Implement:

- Secure Authentication
- RBAC
- Server-side Permission Checks
- Secure Session Cookies
- CSRF Protection
- XSS Protection
- SQL Injection Protection
- Rate Limiting
- Secure File Upload
- MIME Validation
- File Size Limits
- Audit Logs
- HTTPS
- Secure Headers
- Content Security Policy
- Secret Management
- Database Backups

File upload:

- Validate file extension.
- Validate MIME type.
- Validate file size.
- Generate random storage keys.
- Do not trust user-provided filenames.
- Prevent executable file uploads.
- Store files in private object storage.
- Use authorized download endpoints or short-lived signed URLs.
- Support malware scanning where available.

Never expose secrets to client-side bundles.

Never store passwords, OAuth tokens, or session secrets in application logs.

---

# 9. PROJECT STRUCTURE

Use a maintainable structure similar to:

src/
  app/
    (auth)/
    (dashboard)/
    api/
  components/
    common/
    layout/
    forms/
    tables/
    dashboard/
  modules/
    identity/
    organization/
    dashboard/
    work-management/
    helpdesk/
    asset-management/
    laboratory/
    infrastructure/
    project-budget/
    personnel-workload/
    calendar/
    kpi/
    reporting/
    system/
  lib/
    auth/
    db/
    redis/
    storage/
    validation/
    security/
  services/
  hooks/
  types/
  config/

prisma/
  schema.prisma
  migrations/
  seed.ts

tests/
  unit/
  integration/
  e2e/

docker/
  Dockerfile
  docker-compose.yml

docs/
  architecture/
  database/
  api/
  deployment/
  user-manual/

Adapt the structure when technically justified, but maintain module boundaries.

---

# 10. DEVELOPMENT PHASES

Develop in the following order.

PHASE 1: FOUNDATION AND ARCHITECTURE

Tasks:
- Analyze project requirements.
- Create architecture documentation.
- Initialize Next.js.
- Configure TypeScript.
- Install Ant Design.
- Configure Ant Design SSR registry.
- Configure Prisma.
- Configure PostgreSQL.
- Configure Redis.
- Configure environment variables.
- Create Dockerfile.
- Create Docker Compose.
- Create initial application layout.
- Create database migration strategy.

Deliverables:
- Working project foundation.
- Database connection.
- Local Docker environment.
- Architecture documentation.
- Initial UI shell.

Acceptance:
- Application starts successfully.
- Database connection works.
- Docker services run successfully.
- No TypeScript errors.

PHASE 2: AUTHENTICATION AND AUTHORIZATION

Tasks:
- Implement Auth.js.
- Implement Google OAuth.
- Implement Credentials Login.
- Implement password hashing.
- Implement session management.
- Implement RBAC.
- Implement permissions.
- Implement user administration.
- Implement login audit logs.

Acceptance:
- Both login methods work.
- Unauthorized users cannot access protected pages.
- Unauthorized APIs are blocked.
- Roles and permissions are manageable.

PHASE 3: ORGANIZATION AND CORE MANAGEMENT

Tasks:
- Department management.
- Team management.
- Position management.
- Personnel management.
- User-to-personnel mapping.
- Organizational hierarchy.
- Fiscal year settings.
- Central master data.

Acceptance:
- Administrators can configure organizational structures.
- Personnel can belong to appropriate teams.
- Historical relationships can be preserved.

PHASE 4: WORK MANAGEMENT

Tasks:
- Work plan management.
- Project and task management.
- Task assignments.
- Multiple assignees.
- Progress tracking.
- Task comments.
- Evidence attachments.
- Approval workflows.
- Task timeline.
- Task dashboard.

Acceptance:
- Tasks can be created and assigned.
- Staff can report progress.
- Supervisors can review and return work.
- Completed work can be verified.
- Audit history is available.

PHASE 5: IT SERVICE AND ASSET MANAGEMENT

Tasks:
- Helpdesk.
- Ticket workflow.
- SLA.
- Asset registry.
- Asset transfers.
- Maintenance history.
- Laboratory management.
- Device inventory.
- Infrastructure registry.

Acceptance:
- Tickets can be tracked end-to-end.
- Assets have unique identifiers.
- Transfers and maintenance are traceable.
- Infrastructure incidents are recorded.

PHASE 6: PROJECT, BUDGET AND WORKLOAD

Tasks:
- Project management.
- Budget planning.
- Budget allocation.
- Budget expenditure.
- Workload hierarchy.
- Evaluation periods.
- Personnel work records.
- Evidence.
- Workload verification.

Acceptance:
- Budget balances are validated.
- Personnel can submit workload records.
- Supervisors can verify evidence.
- Reports can be generated by period and person.

PHASE 7: CALENDAR, KPI AND REPORTING

Tasks:
- Central calendar.
- Duty schedules.
- Preventive maintenance.
- KPI definitions.
- KPI targets.
- KPI reporting periods.
- Executive dashboard.
- Operational reports.
- Excel and PDF exports.

Acceptance:
- Reports can be filtered by fiscal year.
- KPI values are calculated consistently.
- Dashboard values match database records.
- Exported reports match selected filters.

PHASE 8: INTEGRATION AND QUALITY ASSURANCE

Tasks:
- Notifications.
- Redis and BullMQ.
- Email notifications where configured.
- API integration layer.
- Unit tests.
- Integration tests.
- End-to-end tests.
- Security testing.
- Performance testing.
- Accessibility review.

Acceptance:
- Critical workflows pass tests.
- No critical or high severity security findings remain.
- Background jobs are processed reliably.
- Error handling and logging work correctly.

PHASE 9: PRODUCTION DEPLOYMENT

Tasks:
- Production Dockerfile.
- Production Docker Compose.
- Coolify configuration.
- PostgreSQL persistent storage.
- Redis service.
- Worker service.
- Object storage configuration.
- Domain and HTTPS.
- Health checks.
- Backup automation.
- Restore testing.
- Monitoring.
- Deployment documentation.
- Rollback procedure.

Acceptance:
- Application deploys successfully on Coolify.
- Database survives container recreation.
- Background jobs run independently.
- Backups can be restored.
- Production environment has no development secrets or debug settings.

---

# 11. CODING STANDARDS

- Use TypeScript Strict Mode.
- Avoid `any`.
- Use reusable components.
- Separate UI from business logic.
- Use server-side validation.
- Use centralized error handling.
- Use database transactions where necessary.
- Avoid N+1 queries.
- Implement pagination server-side.
- Implement server-side filtering.
- Add database indexes.
- Use structured logging.
- Write meaningful comments.
- Follow consistent naming conventions.
- Use migration-based schema changes.

Do not create placeholder implementations for core business functionality.

Do not claim a feature is complete unless it is implemented and tested.

---

# 12. CLAUDE CODE WORKING INSTRUCTIONS

Work phase by phase.

Before each phase:

1. Read existing project files.
2. Analyze current architecture.
3. Review previous phase deliverables.
4. Identify dependencies.
5. Create an implementation plan.

During development:

1. Implement complete functionality.
2. Write migrations.
3. Write tests.
4. Run TypeScript checks.
5. Run lint.
6. Run automated tests.
7. Fix errors before continuing.
8. Update documentation.

After each phase:

Provide a report containing:

- Completed features.
- Files created or modified.
- Database changes.
- API changes.
- Tests performed.
- Test results.
- Known issues.
- Security considerations.
- Remaining tasks.

Do not proceed to the next phase if critical acceptance criteria fail.

Maintain a DEVELOPMENT_STATUS.md file to track progress.

Maintain an ARCHITECTURE.md file.

Maintain a CHANGELOG.md file.

Maintain a README.md with installation and deployment instructions.

---

# 13. INITIAL EXECUTION

Start with PHASE 1 only.

Do not implement all modules at once.

First inspect the repository and report its current state.

If the repository is empty, initialize the project using the approved stack.

Create the initial architecture, folder structure, Docker configuration, database connection and application shell.

After completing Phase 1, run all relevant checks and report the results.

Wait for approval before beginning Phase 2.

The final system must be production-ready, secure, maintainable, scalable and deployable on Coolify.

PROJECT NAME: SRU Computer Center Management System
PROJECT CODE: SRU-CCMS
ORGANIZATION: Suratthani Rajabhat University
LANGUAGE: Thai
TIMEZONE: Asia/Bangkok
FISCAL YEAR: Thai Buddhist Era
DEPLOYMENT: Docker on Coolify