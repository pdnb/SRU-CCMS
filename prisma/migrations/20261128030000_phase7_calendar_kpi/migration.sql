-- CreateEnum
CREATE TYPE "calendar_category" AS ENUM ('MEETING', 'TRAINING', 'SERVICE', 'HOLIDAY', 'OTHER');

-- CreateEnum
CREATE TYPE "calendar_visibility" AS ENUM ('ORGANIZATION', 'DEPARTMENT');

-- CreateEnum
CREATE TYPE "scheduled_status" AS ENUM ('SCHEDULED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "duty_type" AS ENUM ('REGULAR', 'AFTER_HOURS', 'HOLIDAY', 'ON_CALL');

-- CreateEnum
CREATE TYPE "maintenance_interval" AS ENUM ('DAY', 'WEEK', 'MONTH', 'YEAR');

-- CreateEnum
CREATE TYPE "occurrence_record_status" AS ENUM ('COMPLETED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "kpi_direction" AS ENUM ('HIGHER_IS_BETTER', 'LOWER_IS_BETTER');

-- CreateEnum
CREATE TYPE "kpi_data_source" AS ENUM ('MANUAL', 'TASK_ON_TIME_RATE', 'TASKS_COMPLETED', 'TICKET_SLA_RATE', 'TICKETS_RESOLVED', 'TICKET_SATISFACTION', 'PM_COMPLETION_RATE');

-- CreateEnum
CREATE TYPE "kpi_period_status" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "kpi_report_status" AS ENUM ('DRAFT', 'CONFIRMED');

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "category" "calendar_category" NOT NULL,
    "visibility" "calendar_visibility" NOT NULL,
    "department_id" UUID,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "all_day" BOOLEAN NOT NULL DEFAULT false,
    "location" VARCHAR(200),
    "status" "scheduled_status" NOT NULL DEFAULT 'SCHEDULED',
    "cancel_reason" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duty_schedules" (
    "id" UUID NOT NULL,
    "personnel_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "type" "duty_type" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "location" VARCHAR(200),
    "note" VARCHAR(1000),
    "status" "scheduled_status" NOT NULL DEFAULT 'SCHEDULED',
    "cancel_reason" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "duty_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_schedules" (
    "id" UUID NOT NULL,
    "schedule_no" VARCHAR(32) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "asset_id" UUID,
    "system_id" UUID,
    "interval_value" INTEGER NOT NULL,
    "interval_unit" "maintenance_interval" NOT NULL,
    "first_due_date" DATE NOT NULL,
    "end_date" DATE,
    "assignee_personnel_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "maintenance_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_schedule_records" (
    "id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "due_date" DATE NOT NULL,
    "status" "occurrence_record_status" NOT NULL,
    "completed_on" DATE,
    "result" VARCHAR(2000) NOT NULL,
    "asset_maintenance_id" UUID,
    "system_maintenance_id" UUID,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_schedule_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kpi_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_definitions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "category_id" UUID NOT NULL,
    "unit_name" VARCHAR(40) NOT NULL,
    "direction" "kpi_direction" NOT NULL,
    "data_source" "kpi_data_source" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kpi_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_periods" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "fiscal_year_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "kpi_period_status" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kpi_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_targets" (
    "id" UUID NOT NULL,
    "definition_id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "department_id" UUID,
    "target_value" DECIMAL(14,2) NOT NULL,
    "warning_value" DECIMAL(14,2),
    "note" VARCHAR(1000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kpi_targets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_reports" (
    "id" UUID NOT NULL,
    "target_id" UUID NOT NULL,
    "status" "kpi_report_status" NOT NULL DEFAULT 'DRAFT',
    "actual_value" DECIMAL(14,2) NOT NULL,
    "numerator" INTEGER,
    "denominator" INTEGER,
    "note" VARCHAR(2000),
    "recorded_by_id" UUID NOT NULL,
    "confirmed_by_id" UUID,
    "confirmed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kpi_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "calendar_events_starts_at_ends_at_idx" ON "calendar_events"("starts_at", "ends_at");

-- CreateIndex
CREATE INDEX "calendar_events_department_id_idx" ON "calendar_events"("department_id");

-- CreateIndex
CREATE INDEX "duty_schedules_starts_at_ends_at_idx" ON "duty_schedules"("starts_at", "ends_at");

-- CreateIndex
CREATE INDEX "duty_schedules_personnel_id_starts_at_idx" ON "duty_schedules"("personnel_id", "starts_at");

-- CreateIndex
CREATE INDEX "duty_schedules_department_id_idx" ON "duty_schedules"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_schedules_schedule_no_key" ON "maintenance_schedules"("schedule_no");

-- CreateIndex
CREATE INDEX "maintenance_schedules_asset_id_idx" ON "maintenance_schedules"("asset_id");

-- CreateIndex
CREATE INDEX "maintenance_schedules_system_id_idx" ON "maintenance_schedules"("system_id");

-- CreateIndex
CREATE INDEX "maintenance_schedules_assignee_personnel_id_idx" ON "maintenance_schedules"("assignee_personnel_id");

-- CreateIndex
CREATE INDEX "maintenance_schedules_first_due_date_idx" ON "maintenance_schedules"("first_due_date");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_schedule_records_asset_maintenance_id_key" ON "maintenance_schedule_records"("asset_maintenance_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_schedule_records_system_maintenance_id_key" ON "maintenance_schedule_records"("system_maintenance_id");

-- CreateIndex
CREATE INDEX "maintenance_schedule_records_due_date_idx" ON "maintenance_schedule_records"("due_date");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_schedule_records_schedule_id_due_date_key" ON "maintenance_schedule_records"("schedule_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "kpi_categories_code_key" ON "kpi_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "kpi_definitions_code_key" ON "kpi_definitions"("code");

-- CreateIndex
CREATE INDEX "kpi_definitions_category_id_idx" ON "kpi_definitions"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "kpi_periods_code_key" ON "kpi_periods"("code");

-- CreateIndex
CREATE INDEX "kpi_periods_fiscal_year_id_idx" ON "kpi_periods"("fiscal_year_id");

-- CreateIndex
CREATE INDEX "kpi_targets_period_id_idx" ON "kpi_targets"("period_id");

-- CreateIndex
CREATE INDEX "kpi_targets_department_id_idx" ON "kpi_targets"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "kpi_targets_definition_id_period_id_department_id_key" ON "kpi_targets"("definition_id", "period_id", "department_id");

-- CreateIndex
CREATE UNIQUE INDEX "kpi_reports_target_id_key" ON "kpi_reports"("target_id");

-- CreateIndex
CREATE INDEX "kpi_reports_status_idx" ON "kpi_reports"("status");

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duty_schedules" ADD CONSTRAINT "duty_schedules_personnel_id_fkey" FOREIGN KEY ("personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duty_schedules" ADD CONSTRAINT "duty_schedules_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duty_schedules" ADD CONSTRAINT "duty_schedules_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "infrastructure_systems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_assignee_personnel_id_fkey" FOREIGN KEY ("assignee_personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedules" ADD CONSTRAINT "maintenance_schedules_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedule_records" ADD CONSTRAINT "maintenance_schedule_records_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "maintenance_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedule_records" ADD CONSTRAINT "maintenance_schedule_records_asset_maintenance_id_fkey" FOREIGN KEY ("asset_maintenance_id") REFERENCES "asset_maintenance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedule_records" ADD CONSTRAINT "maintenance_schedule_records_system_maintenance_id_fkey" FOREIGN KEY ("system_maintenance_id") REFERENCES "infrastructure_maintenance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_schedule_records" ADD CONSTRAINT "maintenance_schedule_records_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_definitions" ADD CONSTRAINT "kpi_definitions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "kpi_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_periods" ADD CONSTRAINT "kpi_periods_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "fiscal_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_targets" ADD CONSTRAINT "kpi_targets_definition_id_fkey" FOREIGN KEY ("definition_id") REFERENCES "kpi_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_targets" ADD CONSTRAINT "kpi_targets_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "kpi_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_targets" ADD CONSTRAINT "kpi_targets_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_targets" ADD CONSTRAINT "kpi_targets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_reports" ADD CONSTRAINT "kpi_reports_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "kpi_targets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_reports" ADD CONSTRAINT "kpi_reports_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_reports" ADD CONSTRAINT "kpi_reports_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

