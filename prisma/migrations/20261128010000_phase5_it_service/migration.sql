-- CreateEnum
CREATE TYPE "ticket_priority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "ticket_status" AS ENUM ('NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ticket_history_action" AS ENUM ('CREATED', 'STATUS', 'ASSIGNED', 'ESCALATED', 'RECLASSIFIED');

-- CreateEnum
CREATE TYPE "asset_status" AS ENUM ('IN_STOCK', 'IN_USE', 'UNDER_MAINTENANCE', 'DAMAGED', 'LOST', 'RETIRED');

-- CreateEnum
CREATE TYPE "maintenance_type" AS ENUM ('PREVENTIVE', 'CORRECTIVE', 'INSPECTION', 'UPGRADE');

-- CreateEnum
CREATE TYPE "maintenance_status" AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "lab_status" AS ENUM ('ACTIVE', 'MAINTENANCE', 'CLOSED');

-- CreateEnum
CREATE TYPE "inspection_result" AS ENUM ('PASS', 'ISSUES', 'FAIL');

-- CreateEnum
CREATE TYPE "system_type" AS ENUM ('SERVER', 'NETWORK_EQUIPMENT', 'WIFI_ACCESS_POINT', 'NETWORK_LINK', 'SERVICE');

-- CreateEnum
CREATE TYPE "system_status" AS ENUM ('OPERATIONAL', 'DEGRADED', 'DOWN', 'MAINTENANCE', 'RETIRED');

-- CreateEnum
CREATE TYPE "severity_level" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "incident_status" AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ip_status" AS ENUM ('ASSIGNED', 'RESERVED');

-- CreateTable
CREATE TABLE "document_number_sequences" (
    "prefix" VARCHAR(8) NOT NULL,
    "fiscal_year" INTEGER NOT NULL,
    "last_value" INTEGER NOT NULL,

    CONSTRAINT "document_number_sequences_pkey" PRIMARY KEY ("prefix","fiscal_year")
);

-- CreateTable
CREATE TABLE "ticket_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "department_id" UUID NOT NULL,
    "team_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ticket_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sla_policies" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "priority" "ticket_priority" NOT NULL,
    "category_id" UUID,
    "response_minutes" INTEGER NOT NULL,
    "resolution_minutes" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sla_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" UUID NOT NULL,
    "ticket_no" VARCHAR(32) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(5000) NOT NULL,
    "category_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "team_id" UUID,
    "asset_id" UUID,
    "priority" "ticket_priority" NOT NULL DEFAULT 'NORMAL',
    "status" "ticket_status" NOT NULL DEFAULT 'NEW',
    "requester_id" UUID NOT NULL,
    "contact_name" VARCHAR(200),
    "contact_phone" VARCHAR(32),
    "location" VARCHAR(200),
    "sla_policy_id" UUID,
    "response_due_at" TIMESTAMPTZ(3),
    "resolution_due_at" TIMESTAMPTZ(3),
    "first_responded_at" TIMESTAMPTZ(3),
    "waiting_since" TIMESTAMPTZ(3),
    "resolution" VARCHAR(5000),
    "resolved_at" TIMESTAMPTZ(3),
    "resolved_by_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "closed_by_id" UUID,
    "closed_without_confirmation" BOOLEAN NOT NULL DEFAULT false,
    "satisfaction_rating" INTEGER,
    "satisfaction_comment" VARCHAR(2000),
    "cancelled_at" TIMESTAMPTZ(3),
    "escalation_level" INTEGER NOT NULL DEFAULT 0,
    "reopen_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_assignments" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "personnel_id" UUID NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" VARCHAR(500),
    "ended_by_id" UUID,
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "ticket_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_histories" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "action" "ticket_history_action" NOT NULL,
    "from_status" "ticket_status",
    "to_status" "ticket_status",
    "detail" VARCHAR(500),
    "note" VARCHAR(5000),
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_comments" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "is_internal" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ticket_attachments" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(127) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_by_id" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "ticket_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "asset_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_locations" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "building" VARCHAR(160),
    "floor" VARCHAR(32),
    "room" VARCHAR(64),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "asset_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL,
    "asset_code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category_id" UUID NOT NULL,
    "property_number" VARCHAR(64),
    "manufacturer" VARCHAR(120),
    "model" VARCHAR(120),
    "serial_number" VARCHAR(120),
    "specification" VARCHAR(1000),
    "status" "asset_status" NOT NULL DEFAULT 'IN_STOCK',
    "department_id" UUID NOT NULL,
    "location_id" UUID,
    "holder_personnel_id" UUID,
    "purchase_date" DATE,
    "purchase_price" DECIMAL(14,2),
    "warranty_end_date" DATE,
    "note" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_transfers" (
    "id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "from_department_id" UUID,
    "to_department_id" UUID NOT NULL,
    "from_location_id" UUID,
    "to_location_id" UUID,
    "from_holder_id" UUID,
    "to_holder_id" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "transferred_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_status_history" (
    "id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "from_status" "asset_status",
    "to_status" "asset_status" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_maintenance" (
    "id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "ticket_id" UUID,
    "type" "maintenance_type" NOT NULL,
    "status" "maintenance_status" NOT NULL DEFAULT 'OPEN',
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "vendor" VARCHAR(200),
    "cost" DECIMAL(14,2),
    "started_on" DATE NOT NULL,
    "completed_on" DATE,
    "result" VARCHAR(2000),
    "out_of_service" BOOLEAN NOT NULL DEFAULT false,
    "status_before" "asset_status",
    "created_by_id" UUID NOT NULL,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "asset_maintenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laboratories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "department_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "caretaker_personnel_id" UUID,
    "capacity" INTEGER NOT NULL,
    "description" VARCHAR(2000),
    "status" "lab_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "laboratories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_devices" (
    "id" UUID NOT NULL,
    "laboratory_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "position" VARCHAR(32) NOT NULL,
    "installed_by_id" UUID NOT NULL,
    "installed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_by_id" UUID,
    "removed_at" TIMESTAMPTZ(3),
    "remove_reason" VARCHAR(500),

    CONSTRAINT "lab_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_inspections" (
    "id" UUID NOT NULL,
    "laboratory_id" UUID NOT NULL,
    "inspected_on" DATE NOT NULL,
    "result" "inspection_result" NOT NULL,
    "computers_total" INTEGER NOT NULL,
    "computers_working" INTEGER NOT NULL,
    "notes" VARCHAR(2000),
    "inspector_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lab_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_usages" (
    "id" UUID NOT NULL,
    "laboratory_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "purpose" VARCHAR(300) NOT NULL,
    "user_group" VARCHAR(200),
    "attendee_count" INTEGER NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "lab_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "infrastructure_systems" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "type" "system_type" NOT NULL,
    "status" "system_status" NOT NULL DEFAULT 'OPERATIONAL',
    "criticality" "severity_level" NOT NULL DEFAULT 'MEDIUM',
    "department_id" UUID NOT NULL,
    "location_id" UUID,
    "asset_id" UUID,
    "owner_personnel_id" UUID,
    "host_system_id" UUID,
    "hostname" VARCHAR(253),
    "operating_system" VARCHAR(120),
    "manufacturer" VARCHAR(120),
    "model" VARCHAR(120),
    "service_url" VARCHAR(500),
    "ssid" VARCHAR(32),
    "description" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "infrastructure_systems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ip_subnets" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "cidr" VARCHAR(49) NOT NULL,
    "gateway" INET,
    "vlan_id" INTEGER,
    "department_id" UUID NOT NULL,
    "description" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ip_subnets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ip_addresses" (
    "id" UUID NOT NULL,
    "subnet_id" UUID NOT NULL,
    "address" INET NOT NULL,
    "status" "ip_status" NOT NULL DEFAULT 'ASSIGNED',
    "system_id" UUID,
    "hostname" VARCHAR(253),
    "description" VARCHAR(500),
    "allocated_by_id" UUID NOT NULL,
    "allocated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_by_id" UUID,
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "ip_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "infrastructure_incidents" (
    "id" UUID NOT NULL,
    "incident_no" VARCHAR(32) NOT NULL,
    "system_id" UUID NOT NULL,
    "ticket_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(5000) NOT NULL,
    "severity" "severity_level" NOT NULL,
    "status" "incident_status" NOT NULL DEFAULT 'OPEN',
    "impact" VARCHAR(2000),
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),
    "resolution" VARCHAR(5000),
    "root_cause" VARCHAR(5000),
    "closed_at" TIMESTAMPTZ(3),
    "owner_personnel_id" UUID,
    "reported_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "infrastructure_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "infrastructure_incident_updates" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "from_status" "incident_status",
    "to_status" "incident_status" NOT NULL,
    "note" VARCHAR(5000) NOT NULL,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "infrastructure_incident_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "infrastructure_maintenance" (
    "id" UUID NOT NULL,
    "system_id" UUID NOT NULL,
    "incident_id" UUID,
    "type" "maintenance_type" NOT NULL,
    "status" "maintenance_status" NOT NULL DEFAULT 'OPEN',
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "vendor" VARCHAR(200),
    "cost" DECIMAL(14,2),
    "started_on" DATE NOT NULL,
    "completed_on" DATE,
    "result" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "infrastructure_maintenance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ticket_categories_code_key" ON "ticket_categories"("code");

-- CreateIndex
CREATE INDEX "ticket_categories_department_id_idx" ON "ticket_categories"("department_id");

-- CreateIndex
CREATE INDEX "ticket_categories_team_id_idx" ON "ticket_categories"("team_id");

-- CreateIndex
CREATE INDEX "sla_policies_category_id_idx" ON "sla_policies"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_ticket_no_key" ON "tickets"("ticket_no");

-- CreateIndex
CREATE INDEX "tickets_status_resolution_due_at_idx" ON "tickets"("status", "resolution_due_at");

-- CreateIndex
CREATE INDEX "tickets_department_id_idx" ON "tickets"("department_id");

-- CreateIndex
CREATE INDEX "tickets_team_id_idx" ON "tickets"("team_id");

-- CreateIndex
CREATE INDEX "tickets_requester_id_idx" ON "tickets"("requester_id");

-- CreateIndex
CREATE INDEX "tickets_category_id_idx" ON "tickets"("category_id");

-- CreateIndex
CREATE INDEX "tickets_asset_id_idx" ON "tickets"("asset_id");

-- CreateIndex
CREATE INDEX "tickets_priority_idx" ON "tickets"("priority");

-- CreateIndex
CREATE INDEX "tickets_created_at_idx" ON "tickets"("created_at");

-- CreateIndex
CREATE INDEX "ticket_assignments_ticket_id_idx" ON "ticket_assignments"("ticket_id");

-- CreateIndex
CREATE INDEX "ticket_assignments_personnel_id_ended_at_idx" ON "ticket_assignments"("personnel_id", "ended_at");

-- CreateIndex
CREATE INDEX "ticket_histories_ticket_id_created_at_idx" ON "ticket_histories"("ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "ticket_comments_ticket_id_created_at_idx" ON "ticket_comments"("ticket_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_attachments_storage_key_key" ON "ticket_attachments"("storage_key");

-- CreateIndex
CREATE INDEX "ticket_attachments_ticket_id_idx" ON "ticket_attachments"("ticket_id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_categories_code_key" ON "asset_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "asset_locations_code_key" ON "asset_locations"("code");

-- CreateIndex
CREATE UNIQUE INDEX "assets_asset_code_key" ON "assets"("asset_code");

-- CreateIndex
CREATE UNIQUE INDEX "assets_property_number_key" ON "assets"("property_number");

-- CreateIndex
CREATE INDEX "assets_category_id_idx" ON "assets"("category_id");

-- CreateIndex
CREATE INDEX "assets_department_id_idx" ON "assets"("department_id");

-- CreateIndex
CREATE INDEX "assets_location_id_idx" ON "assets"("location_id");

-- CreateIndex
CREATE INDEX "assets_holder_personnel_id_idx" ON "assets"("holder_personnel_id");

-- CreateIndex
CREATE INDEX "assets_status_idx" ON "assets"("status");

-- CreateIndex
CREATE INDEX "assets_warranty_end_date_idx" ON "assets"("warranty_end_date");

-- CreateIndex
CREATE INDEX "asset_transfers_asset_id_created_at_idx" ON "asset_transfers"("asset_id", "created_at");

-- CreateIndex
CREATE INDEX "asset_status_history_asset_id_created_at_idx" ON "asset_status_history"("asset_id", "created_at");

-- CreateIndex
CREATE INDEX "asset_maintenance_asset_id_started_on_idx" ON "asset_maintenance"("asset_id", "started_on");

-- CreateIndex
CREATE INDEX "asset_maintenance_ticket_id_idx" ON "asset_maintenance"("ticket_id");

-- CreateIndex
CREATE INDEX "asset_maintenance_status_idx" ON "asset_maintenance"("status");

-- CreateIndex
CREATE UNIQUE INDEX "laboratories_code_key" ON "laboratories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "laboratories_location_id_key" ON "laboratories"("location_id");

-- CreateIndex
CREATE INDEX "laboratories_department_id_idx" ON "laboratories"("department_id");

-- CreateIndex
CREATE INDEX "laboratories_caretaker_personnel_id_idx" ON "laboratories"("caretaker_personnel_id");

-- CreateIndex
CREATE INDEX "laboratories_status_idx" ON "laboratories"("status");

-- CreateIndex
CREATE INDEX "lab_devices_laboratory_id_removed_at_idx" ON "lab_devices"("laboratory_id", "removed_at");

-- CreateIndex
CREATE INDEX "lab_devices_asset_id_idx" ON "lab_devices"("asset_id");

-- CreateIndex
CREATE INDEX "lab_inspections_laboratory_id_inspected_on_idx" ON "lab_inspections"("laboratory_id", "inspected_on");

-- CreateIndex
CREATE INDEX "lab_usages_laboratory_id_starts_at_idx" ON "lab_usages"("laboratory_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "infrastructure_systems_code_key" ON "infrastructure_systems"("code");

-- CreateIndex
CREATE UNIQUE INDEX "infrastructure_systems_asset_id_key" ON "infrastructure_systems"("asset_id");

-- CreateIndex
CREATE INDEX "infrastructure_systems_department_id_idx" ON "infrastructure_systems"("department_id");

-- CreateIndex
CREATE INDEX "infrastructure_systems_type_status_idx" ON "infrastructure_systems"("type", "status");

-- CreateIndex
CREATE INDEX "infrastructure_systems_owner_personnel_id_idx" ON "infrastructure_systems"("owner_personnel_id");

-- CreateIndex
CREATE INDEX "infrastructure_systems_host_system_id_idx" ON "infrastructure_systems"("host_system_id");

-- CreateIndex
CREATE UNIQUE INDEX "ip_subnets_code_key" ON "ip_subnets"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ip_subnets_cidr_key" ON "ip_subnets"("cidr");

-- CreateIndex
CREATE INDEX "ip_subnets_department_id_idx" ON "ip_subnets"("department_id");

-- CreateIndex
CREATE INDEX "ip_addresses_subnet_id_released_at_idx" ON "ip_addresses"("subnet_id", "released_at");

-- CreateIndex
CREATE INDEX "ip_addresses_system_id_idx" ON "ip_addresses"("system_id");

-- CreateIndex
CREATE UNIQUE INDEX "infrastructure_incidents_incident_no_key" ON "infrastructure_incidents"("incident_no");

-- CreateIndex
CREATE INDEX "infrastructure_incidents_system_id_occurred_at_idx" ON "infrastructure_incidents"("system_id", "occurred_at");

-- CreateIndex
CREATE INDEX "infrastructure_incidents_status_severity_idx" ON "infrastructure_incidents"("status", "severity");

-- CreateIndex
CREATE INDEX "infrastructure_incidents_ticket_id_idx" ON "infrastructure_incidents"("ticket_id");

-- CreateIndex
CREATE INDEX "infrastructure_incident_updates_incident_id_created_at_idx" ON "infrastructure_incident_updates"("incident_id", "created_at");

-- CreateIndex
CREATE INDEX "infrastructure_maintenance_system_id_started_on_idx" ON "infrastructure_maintenance"("system_id", "started_on");

-- CreateIndex
CREATE INDEX "infrastructure_maintenance_incident_id_idx" ON "infrastructure_maintenance"("incident_id");

-- CreateIndex
CREATE INDEX "infrastructure_maintenance_status_idx" ON "infrastructure_maintenance"("status");

-- AddForeignKey
ALTER TABLE "ticket_categories" ADD CONSTRAINT "ticket_categories_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_categories" ADD CONSTRAINT "ticket_categories_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sla_policies" ADD CONSTRAINT "sla_policies_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "ticket_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "ticket_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_sla_policy_id_fkey" FOREIGN KEY ("sla_policy_id") REFERENCES "sla_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_assignments" ADD CONSTRAINT "ticket_assignments_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_assignments" ADD CONSTRAINT "ticket_assignments_personnel_id_fkey" FOREIGN KEY ("personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_assignments" ADD CONSTRAINT "ticket_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_assignments" ADD CONSTRAINT "ticket_assignments_ended_by_id_fkey" FOREIGN KEY ("ended_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_histories" ADD CONSTRAINT "ticket_histories_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_histories" ADD CONSTRAINT "ticket_histories_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_comments" ADD CONSTRAINT "ticket_comments_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_comments" ADD CONSTRAINT "ticket_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_attachments" ADD CONSTRAINT "ticket_attachments_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_attachments" ADD CONSTRAINT "ticket_attachments_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_attachments" ADD CONSTRAINT "ticket_attachments_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "asset_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_holder_personnel_id_fkey" FOREIGN KEY ("holder_personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_from_department_id_fkey" FOREIGN KEY ("from_department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_to_department_id_fkey" FOREIGN KEY ("to_department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "asset_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "asset_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_from_holder_id_fkey" FOREIGN KEY ("from_holder_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_to_holder_id_fkey" FOREIGN KEY ("to_holder_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_transfers" ADD CONSTRAINT "asset_transfers_transferred_by_id_fkey" FOREIGN KEY ("transferred_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_status_history" ADD CONSTRAINT "asset_status_history_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_status_history" ADD CONSTRAINT "asset_status_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance" ADD CONSTRAINT "asset_maintenance_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance" ADD CONSTRAINT "asset_maintenance_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance" ADD CONSTRAINT "asset_maintenance_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_maintenance" ADD CONSTRAINT "asset_maintenance_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratories" ADD CONSTRAINT "laboratories_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratories" ADD CONSTRAINT "laboratories_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "asset_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratories" ADD CONSTRAINT "laboratories_caretaker_personnel_id_fkey" FOREIGN KEY ("caretaker_personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_devices" ADD CONSTRAINT "lab_devices_laboratory_id_fkey" FOREIGN KEY ("laboratory_id") REFERENCES "laboratories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_devices" ADD CONSTRAINT "lab_devices_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_devices" ADD CONSTRAINT "lab_devices_installed_by_id_fkey" FOREIGN KEY ("installed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_devices" ADD CONSTRAINT "lab_devices_removed_by_id_fkey" FOREIGN KEY ("removed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_inspections" ADD CONSTRAINT "lab_inspections_laboratory_id_fkey" FOREIGN KEY ("laboratory_id") REFERENCES "laboratories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_inspections" ADD CONSTRAINT "lab_inspections_inspector_id_fkey" FOREIGN KEY ("inspector_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_usages" ADD CONSTRAINT "lab_usages_laboratory_id_fkey" FOREIGN KEY ("laboratory_id") REFERENCES "laboratories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_usages" ADD CONSTRAINT "lab_usages_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_usages" ADD CONSTRAINT "lab_usages_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_systems" ADD CONSTRAINT "infrastructure_systems_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_systems" ADD CONSTRAINT "infrastructure_systems_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "asset_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_systems" ADD CONSTRAINT "infrastructure_systems_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_systems" ADD CONSTRAINT "infrastructure_systems_owner_personnel_id_fkey" FOREIGN KEY ("owner_personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_systems" ADD CONSTRAINT "infrastructure_systems_host_system_id_fkey" FOREIGN KEY ("host_system_id") REFERENCES "infrastructure_systems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ip_subnets" ADD CONSTRAINT "ip_subnets_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ip_addresses" ADD CONSTRAINT "ip_addresses_subnet_id_fkey" FOREIGN KEY ("subnet_id") REFERENCES "ip_subnets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ip_addresses" ADD CONSTRAINT "ip_addresses_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "infrastructure_systems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ip_addresses" ADD CONSTRAINT "ip_addresses_allocated_by_id_fkey" FOREIGN KEY ("allocated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ip_addresses" ADD CONSTRAINT "ip_addresses_released_by_id_fkey" FOREIGN KEY ("released_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_incidents" ADD CONSTRAINT "infrastructure_incidents_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "infrastructure_systems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_incidents" ADD CONSTRAINT "infrastructure_incidents_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_incidents" ADD CONSTRAINT "infrastructure_incidents_owner_personnel_id_fkey" FOREIGN KEY ("owner_personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_incidents" ADD CONSTRAINT "infrastructure_incidents_reported_by_id_fkey" FOREIGN KEY ("reported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_incident_updates" ADD CONSTRAINT "infrastructure_incident_updates_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "infrastructure_incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_incident_updates" ADD CONSTRAINT "infrastructure_incident_updates_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_maintenance" ADD CONSTRAINT "infrastructure_maintenance_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "infrastructure_systems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_maintenance" ADD CONSTRAINT "infrastructure_maintenance_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "infrastructure_incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_maintenance" ADD CONSTRAINT "infrastructure_maintenance_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "infrastructure_maintenance" ADD CONSTRAINT "infrastructure_maintenance_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

