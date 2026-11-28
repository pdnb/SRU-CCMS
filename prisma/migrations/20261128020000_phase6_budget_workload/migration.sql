-- CreateEnum
CREATE TYPE "funding_source" AS ENUM ('GOVERNMENT', 'REVENUE', 'OTHER');

-- CreateEnum
CREATE TYPE "budget_plan_status" AS ENUM ('DRAFT', 'ACTIVE', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "budget_transaction_type" AS ENUM ('ALLOCATION', 'REDUCTION', 'TRANSFER_IN', 'TRANSFER_OUT', 'EXPENDITURE', 'REVERSAL');

-- CreateEnum
CREATE TYPE "workload_period_status" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "workload_record_status" AS ENUM ('DRAFT', 'SUBMITTED', 'RETURNED', 'VERIFIED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "workload_decision" AS ENUM ('PENDING', 'VERIFIED', 'RETURNED', 'REJECTED');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "objective" VARCHAR(2000);

-- CreateTable
CREATE TABLE "project_milestones" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "due_date" DATE NOT NULL,
    "completed_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_results" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "summary" VARCHAR(5000) NOT NULL,
    "outputs" VARCHAR(5000),
    "problems" VARCHAR(5000),
    "recommendations" VARCHAR(5000),
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "budget_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_plans" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "fiscal_year_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "funding_source" "funding_source" NOT NULL,
    "funding_source_name" VARCHAR(160),
    "total_amount" DECIMAL(14,2) NOT NULL,
    "status" "budget_plan_status" NOT NULL DEFAULT 'DRAFT',
    "note" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "budget_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_items" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "project_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "allocated_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "spent_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "budget_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_transactions" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "type" "budget_transaction_type" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "transaction_date" DATE NOT NULL,
    "document_no" VARCHAR(64),
    "description" VARCHAR(500) NOT NULL,
    "transfer_id" UUID,
    "reverses_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budget_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workload_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workload_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workload_groups" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workload_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workload_items" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" VARCHAR(1000),
    "unit_name" VARCHAR(64) NOT NULL,
    "score_per_unit" DECIMAL(8,2) NOT NULL,
    "min_evidence_count" INTEGER NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workload_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workload_periods" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "fiscal_year_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "workload_period_status" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workload_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workload_records" (
    "id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "personnel_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "activity_date" DATE NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "quantity" DECIMAL(10,2) NOT NULL,
    "category_name" VARCHAR(200) NOT NULL,
    "group_name" VARCHAR(200) NOT NULL,
    "item_name" VARCHAR(200) NOT NULL,
    "unit_name" VARCHAR(64) NOT NULL,
    "score_per_unit" DECIMAL(8,2) NOT NULL,
    "total_score" DECIMAL(14,2) NOT NULL,
    "status" "workload_record_status" NOT NULL DEFAULT 'DRAFT',
    "submission_round" INTEGER NOT NULL DEFAULT 0,
    "submitted_at" TIMESTAMPTZ(3),
    "verified_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workload_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workload_evidences" (
    "id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(127) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_by_id" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "workload_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workload_approvals" (
    "id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "status" "workload_decision" NOT NULL DEFAULT 'PENDING',
    "submitted_by_id" UUID NOT NULL,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "quantity" DECIMAL(10,2) NOT NULL,
    "total_score" DECIMAL(14,2) NOT NULL,
    "evidence_count" INTEGER NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "comment" VARCHAR(2000),

    CONSTRAINT "workload_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_milestones_project_id_due_date_idx" ON "project_milestones"("project_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "project_results_project_id_key" ON "project_results"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "budget_categories_code_key" ON "budget_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "budget_plans_code_key" ON "budget_plans"("code");

-- CreateIndex
CREATE INDEX "budget_plans_fiscal_year_id_funding_source_idx" ON "budget_plans"("fiscal_year_id", "funding_source");

-- CreateIndex
CREATE INDEX "budget_plans_department_id_idx" ON "budget_plans"("department_id");

-- CreateIndex
CREATE INDEX "budget_plans_status_idx" ON "budget_plans"("status");

-- CreateIndex
CREATE INDEX "budget_items_category_id_idx" ON "budget_items"("category_id");

-- CreateIndex
CREATE INDEX "budget_items_project_id_idx" ON "budget_items"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "budget_items_plan_id_name_key" ON "budget_items"("plan_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "budget_transactions_reverses_id_key" ON "budget_transactions"("reverses_id");

-- CreateIndex
CREATE INDEX "budget_transactions_item_id_created_at_idx" ON "budget_transactions"("item_id", "created_at");

-- CreateIndex
CREATE INDEX "budget_transactions_transfer_id_idx" ON "budget_transactions"("transfer_id");

-- CreateIndex
CREATE INDEX "budget_transactions_transaction_date_idx" ON "budget_transactions"("transaction_date");

-- CreateIndex
CREATE UNIQUE INDEX "workload_categories_code_key" ON "workload_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "workload_groups_code_key" ON "workload_groups"("code");

-- CreateIndex
CREATE INDEX "workload_groups_category_id_idx" ON "workload_groups"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "workload_items_code_key" ON "workload_items"("code");

-- CreateIndex
CREATE INDEX "workload_items_group_id_idx" ON "workload_items"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "workload_periods_code_key" ON "workload_periods"("code");

-- CreateIndex
CREATE INDEX "workload_periods_fiscal_year_id_idx" ON "workload_periods"("fiscal_year_id");

-- CreateIndex
CREATE INDEX "workload_periods_status_idx" ON "workload_periods"("status");

-- CreateIndex
CREATE INDEX "workload_records_period_id_personnel_id_idx" ON "workload_records"("period_id", "personnel_id");

-- CreateIndex
CREATE INDEX "workload_records_personnel_id_activity_date_idx" ON "workload_records"("personnel_id", "activity_date");

-- CreateIndex
CREATE INDEX "workload_records_department_id_idx" ON "workload_records"("department_id");

-- CreateIndex
CREATE INDEX "workload_records_item_id_idx" ON "workload_records"("item_id");

-- CreateIndex
CREATE INDEX "workload_records_status_submitted_at_idx" ON "workload_records"("status", "submitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "workload_evidences_storage_key_key" ON "workload_evidences"("storage_key");

-- CreateIndex
CREATE INDEX "workload_evidences_record_id_idx" ON "workload_evidences"("record_id");

-- CreateIndex
CREATE INDEX "workload_approvals_decided_by_id_idx" ON "workload_approvals"("decided_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "workload_approvals_record_id_round_key" ON "workload_approvals"("record_id", "round");

-- AddForeignKey
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_results" ADD CONSTRAINT "project_results_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_results" ADD CONSTRAINT "project_results_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_plans" ADD CONSTRAINT "budget_plans_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "fiscal_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_plans" ADD CONSTRAINT "budget_plans_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_plans" ADD CONSTRAINT "budget_plans_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "budget_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "budget_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_transactions" ADD CONSTRAINT "budget_transactions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "budget_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_transactions" ADD CONSTRAINT "budget_transactions_reverses_id_fkey" FOREIGN KEY ("reverses_id") REFERENCES "budget_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_transactions" ADD CONSTRAINT "budget_transactions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_groups" ADD CONSTRAINT "workload_groups_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "workload_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_items" ADD CONSTRAINT "workload_items_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "workload_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_periods" ADD CONSTRAINT "workload_periods_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "fiscal_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_records" ADD CONSTRAINT "workload_records_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "workload_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_records" ADD CONSTRAINT "workload_records_personnel_id_fkey" FOREIGN KEY ("personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_records" ADD CONSTRAINT "workload_records_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "workload_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_records" ADD CONSTRAINT "workload_records_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_evidences" ADD CONSTRAINT "workload_evidences_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "workload_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_evidences" ADD CONSTRAINT "workload_evidences_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_evidences" ADD CONSTRAINT "workload_evidences_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_approvals" ADD CONSTRAINT "workload_approvals_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "workload_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_approvals" ADD CONSTRAINT "workload_approvals_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workload_approvals" ADD CONSTRAINT "workload_approvals_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

