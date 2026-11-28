-- Phase 3 — defensive constraints that Prisma's schema language cannot express.

-- Codes are uppercase Latin identifiers (stable, integration-friendly).
ALTER TABLE "departments"
  ADD CONSTRAINT "departments_code_format"
  CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');

ALTER TABLE "positions"
  ADD CONSTRAINT "positions_code_format"
  CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');

ALTER TABLE "teams"
  ADD CONSTRAINT "teams_code_format"
  CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');

ALTER TABLE "master_data_categories"
  ADD CONSTRAINT "master_data_categories_code_format"
  CHECK ("code" ~ '^[A-Z][A-Z0-9_]{1,63}$');

ALTER TABLE "master_data_items"
  ADD CONSTRAINT "master_data_items_code_format"
  CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]{0,63}$');

ALTER TABLE "personnel"
  ADD CONSTRAINT "personnel_employee_code_format"
  CHECK ("employee_code" ~ '^[A-Za-z0-9._-]{2,32}$');

ALTER TABLE "personnel"
  ADD CONSTRAINT "personnel_email_lowercase"
  CHECK ("email" IS NULL OR ("email" = lower("email") AND position('@' in "email") > 1));

-- A department cannot be its own parent.
ALTER TABLE "departments"
  ADD CONSTRAINT "departments_parent_not_self"
  CHECK ("parent_id" IS NULL OR "parent_id" <> "id");

-- Dates: started before ended, fiscal year range sane.
ALTER TABLE "personnel"
  ADD CONSTRAINT "personnel_dates_ordered"
  CHECK ("ended_at" IS NULL OR "hired_at" IS NULL OR "ended_at" >= "hired_at");

ALTER TABLE "personnel_assignments"
  ADD CONSTRAINT "personnel_assignments_dates_ordered"
  CHECK ("end_date" IS NULL OR "end_date" >= "start_date");

ALTER TABLE "team_members"
  ADD CONSTRAINT "team_members_dates_ordered"
  CHECK ("end_date" IS NULL OR "end_date" >= "start_date");

ALTER TABLE "fiscal_years"
  ADD CONSTRAINT "fiscal_years_dates_ordered"
  CHECK ("end_date" > "start_date");

ALTER TABLE "fiscal_years"
  ADD CONSTRAINT "fiscal_years_year_range"
  CHECK ("year" BETWEEN 2400 AND 2700);

-- Historical integrity: exactly one current (open) assignment per person.
CREATE UNIQUE INDEX "personnel_assignments_one_open_per_personnel"
  ON "personnel_assignments" ("personnel_id")
  WHERE "end_date" IS NULL;

-- A person can hold one open membership per team, and each team has at most one leader.
CREATE UNIQUE INDEX "team_members_one_open_per_team_personnel"
  ON "team_members" ("team_id", "personnel_id")
  WHERE "end_date" IS NULL;

CREATE UNIQUE INDEX "team_members_one_open_leader_per_team"
  ON "team_members" ("team_id")
  WHERE "end_date" IS NULL AND "role" = 'LEADER';

-- Exactly one current fiscal year at most.
CREATE UNIQUE INDEX "fiscal_years_one_current"
  ON "fiscal_years" ("is_current")
  WHERE "is_current" = true;
