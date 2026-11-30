-- Phase 7 integrity rules (ADR-0009). Services check these first to give clear
-- messages; PostgreSQL enforces them even if a service is bypassed.
-- "work_reject_history_change" (Phase 4), "service_protect_finished" (Phase 5)
-- and btree_gist (Phase 3) already exist.

-- Calendar events ----------------------------------------------------------------

ALTER TABLE "calendar_events"
  ADD CONSTRAINT "calendar_events_period" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "calendar_events_audience"
    CHECK (("visibility" = 'DEPARTMENT') = ("department_id" IS NOT NULL)),
  ADD CONSTRAINT "calendar_events_cancellation"
    CHECK (("status" = 'CANCELLED') = (COALESCE(btrim("cancel_reason"), '') <> ''));

CREATE TRIGGER "calendar_events_immutable"
  BEFORE UPDATE OR DELETE ON "calendar_events"
  FOR EACH ROW EXECUTE FUNCTION "service_protect_finished"('CANCELLED');

-- Duty roster ---------------------------------------------------------------------

ALTER TABLE "duty_schedules"
  ADD CONSTRAINT "duty_schedules_period"
    CHECK ("ends_at" > "starts_at" AND "ends_at" <= "starts_at" + INTERVAL '24 hours'),
  ADD CONSTRAINT "duty_schedules_cancellation"
    CHECK (("status" = 'CANCELLED') = (COALESCE(btrim("cancel_reason"), '') <> '')),
  ADD CONSTRAINT "duty_schedules_no_overlap"
    EXCLUDE USING gist ("personnel_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&)
    WHERE ("status" = 'SCHEDULED');

CREATE TRIGGER "duty_schedules_immutable"
  BEFORE UPDATE OR DELETE ON "duty_schedules"
  FOR EACH ROW EXECUTE FUNCTION "service_protect_finished"('CANCELLED');

-- Preventive maintenance ----------------------------------------------------------

ALTER TABLE "maintenance_schedules"
  ADD CONSTRAINT "maintenance_schedules_target" CHECK (num_nonnulls("asset_id", "system_id") = 1),
  ADD CONSTRAINT "maintenance_schedules_interval" CHECK ("interval_value" BETWEEN 1 AND 365);

CREATE FUNCTION "maintenance_schedule_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'maintenance schedules are ended, never deleted';
  END IF;
  IF (NEW."asset_id", NEW."system_id", NEW."interval_value", NEW."interval_unit", NEW."first_due_date")
       IS DISTINCT FROM
     (OLD."asset_id", OLD."system_id", OLD."interval_value", OLD."interval_unit", OLD."first_due_date")
     AND EXISTS (SELECT 1 FROM "maintenance_schedule_records" WHERE "schedule_id" = OLD."id") THEN
    RAISE EXCEPTION 'the recurrence of a schedule with records cannot change';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "maintenance_schedules_guard"
  BEFORE UPDATE OR DELETE ON "maintenance_schedules"
  FOR EACH ROW EXECUTE FUNCTION "maintenance_schedule_guard"();

ALTER TABLE "maintenance_schedule_records"
  ADD CONSTRAINT "maintenance_schedule_records_outcome"
    CHECK (
      btrim("result") <> ''
      AND CASE "status"
        WHEN 'COMPLETED' THEN
          "completed_on" IS NOT NULL
          AND num_nonnulls("asset_maintenance_id", "system_maintenance_id") = 1
        ELSE
          "completed_on" IS NULL
          AND num_nonnulls("asset_maintenance_id", "system_maintenance_id") = 0
      END
    );

CREATE TRIGGER "maintenance_schedule_records_append_only"
  BEFORE UPDATE OR DELETE ON "maintenance_schedule_records"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();

-- KPI ------------------------------------------------------------------------------

ALTER TABLE "kpi_categories"
  ADD CONSTRAINT "kpi_categories_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');
ALTER TABLE "kpi_definitions"
  ADD CONSTRAINT "kpi_definitions_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');
ALTER TABLE "kpi_periods"
  ADD CONSTRAINT "kpi_periods_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  ADD CONSTRAINT "kpi_periods_dates" CHECK ("end_date" >= "start_date");

ALTER TABLE "kpi_targets"
  ADD CONSTRAINT "kpi_targets_values"
    CHECK ("target_value" >= 0 AND ("warning_value" IS NULL OR "warning_value" >= 0));

-- NULLs are distinct in the composite unique index, so the organisation-wide
-- target needs its own.
CREATE UNIQUE INDEX "kpi_targets_one_organisation_wide"
  ON "kpi_targets" ("definition_id", "period_id") WHERE "department_id" IS NULL;

ALTER TABLE "kpi_reports"
  ADD CONSTRAINT "kpi_reports_confirmation"
    CHECK (
      ("status" = 'CONFIRMED') = ("confirmed_at" IS NOT NULL)
      AND ("confirmed_at" IS NULL) = ("confirmed_by_id" IS NULL)
    ),
  ADD CONSTRAINT "kpi_reports_values"
    CHECK (
      "actual_value" >= 0
      AND ("numerator" IS NULL OR "numerator" >= 0)
      AND ("denominator" IS NULL OR "denominator" >= 0)
    );

CREATE FUNCTION "kpi_report_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" <> 'CONFIRMED' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  -- The only permitted change is reopening, with the figure left untouched.
  IF TG_OP = 'UPDATE'
     AND NEW."status" = 'DRAFT'
     AND (NEW."target_id", NEW."actual_value", NEW."numerator", NEW."denominator")
         IS NOT DISTINCT FROM
         (OLD."target_id", OLD."actual_value", OLD."numerator", OLD."denominator") THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'a confirmed KPI result is frozen';
END;
$$;

CREATE TRIGGER "kpi_reports_guard"
  BEFORE UPDATE OR DELETE ON "kpi_reports"
  FOR EACH ROW EXECUTE FUNCTION "kpi_report_guard"();

CREATE FUNCTION "kpi_target_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "kpi_reports" WHERE "target_id" = OLD."id" AND "status" = 'CONFIRMED'
  ) THEN
    RAISE EXCEPTION 'a target with a confirmed result is frozen';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER "kpi_targets_guard"
  BEFORE UPDATE OR DELETE ON "kpi_targets"
  FOR EACH ROW EXECUTE FUNCTION "kpi_target_guard"();

CREATE FUNCTION "kpi_definition_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."direction", NEW."data_source") IS DISTINCT FROM (OLD."direction", OLD."data_source")
     AND EXISTS (SELECT 1 FROM "kpi_targets" WHERE "definition_id" = OLD."id") THEN
    RAISE EXCEPTION 'direction and data source cannot change once a KPI has targets';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "kpi_definitions_guard"
  BEFORE UPDATE ON "kpi_definitions"
  FOR EACH ROW EXECUTE FUNCTION "kpi_definition_guard"();
