-- Phase 5 — integrity rules Prisma's schema language cannot express.

-- Master data -----------------------------------------------------------------

ALTER TABLE "ticket_categories"
  ADD CONSTRAINT "ticket_categories_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');
ALTER TABLE "asset_categories"
  ADD CONSTRAINT "asset_categories_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');
ALTER TABLE "asset_locations"
  ADD CONSTRAINT "asset_locations_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');

ALTER TABLE "sla_policies"
  ADD CONSTRAINT "sla_policies_minutes"
    CHECK ("response_minutes" > 0 AND "resolution_minutes" >= "response_minutes");

-- One active policy per priority for the default and for each category.
CREATE UNIQUE INDEX "sla_policies_active_default"
  ON "sla_policies" ("priority") WHERE "is_active" AND "category_id" IS NULL;
CREATE UNIQUE INDEX "sla_policies_active_category"
  ON "sla_policies" ("category_id", "priority") WHERE "is_active" AND "category_id" IS NOT NULL;

-- Helpdesk --------------------------------------------------------------------

ALTER TABLE "tickets"
  ADD CONSTRAINT "tickets_escalation_range" CHECK ("escalation_level" BETWEEN 0 AND 3),
  ADD CONSTRAINT "tickets_reopen_count" CHECK ("reopen_count" >= 0),
  ADD CONSTRAINT "tickets_waiting_consistency"
    CHECK (("status" = 'WAITING') = ("waiting_since" IS NOT NULL)),
  ADD CONSTRAINT "tickets_resolution_consistency"
    CHECK (
      ("resolved_at" IS NULL) = ("resolved_by_id" IS NULL)
      AND (
        "status" NOT IN ('RESOLVED', 'CLOSED')
        OR ("resolved_at" IS NOT NULL AND COALESCE(btrim("resolution"), '') <> '')
      )
      AND ("status" IN ('RESOLVED', 'CLOSED') OR "resolved_at" IS NULL)
    ),
  ADD CONSTRAINT "tickets_closure_consistency"
    CHECK (
      ("status" = 'CLOSED') = ("closed_at" IS NOT NULL)
      AND ("closed_at" IS NULL) = ("closed_by_id" IS NULL)
      AND ("status" = 'CLOSED' OR NOT "closed_without_confirmation")
    ),
  ADD CONSTRAINT "tickets_cancellation_consistency"
    CHECK (("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)),
  -- A rating only ever comes from a requester confirming the result.
  ADD CONSTRAINT "tickets_rating"
    CHECK (
      "satisfaction_rating" IS NULL
      OR (
        "satisfaction_rating" BETWEEN 1 AND 5
        AND "status" = 'CLOSED'
        AND NOT "closed_without_confirmation"
      )
    );

CREATE UNIQUE INDEX "ticket_assignments_one_current"
  ON "ticket_assignments" ("ticket_id") WHERE "ended_at" IS NULL;
ALTER TABLE "ticket_assignments"
  ADD CONSTRAINT "ticket_assignments_end"
    CHECK (("ended_at" IS NULL) = ("ended_by_id" IS NULL));

ALTER TABLE "ticket_attachments"
  ADD CONSTRAINT "ticket_attachments_size" CHECK ("size_bytes" > 0),
  ADD CONSTRAINT "ticket_attachments_sha256" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "ticket_attachments_deletion"
    CHECK (("deleted_at" IS NULL) = ("deleted_by_id" IS NULL));

-- Assets ----------------------------------------------------------------------

ALTER TABLE "assets"
  ADD CONSTRAINT "assets_price" CHECK ("purchase_price" IS NULL OR "purchase_price" >= 0),
  ADD CONSTRAINT "assets_retired_unheld"
    CHECK ("status" <> 'RETIRED' OR "holder_personnel_id" IS NULL);

CREATE UNIQUE INDEX "assets_serial_per_manufacturer"
  ON "assets" (lower(COALESCE("manufacturer", '')), lower("serial_number"))
  WHERE "serial_number" IS NOT NULL;

CREATE FUNCTION "asset_code_is_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."asset_code" <> OLD."asset_code" THEN
    RAISE EXCEPTION 'asset code is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "assets_code_immutable"
  BEFORE UPDATE ON "assets"
  FOR EACH ROW EXECUTE FUNCTION "asset_code_is_immutable"();

ALTER TABLE "asset_maintenance"
  ADD CONSTRAINT "asset_maintenance_cost" CHECK ("cost" IS NULL OR "cost" >= 0),
  ADD CONSTRAINT "asset_maintenance_dates"
    CHECK ("completed_on" IS NULL OR "completed_on" >= "started_on"),
  ADD CONSTRAINT "asset_maintenance_closure"
    CHECK (
      ("status" = 'OPEN') = ("closed_at" IS NULL)
      AND ("closed_at" IS NULL) = ("closed_by_id" IS NULL)
      AND (
        "status" <> 'COMPLETED'
        OR ("completed_on" IS NOT NULL AND COALESCE(btrim("result"), '') <> '')
      )
    ),
  ADD CONSTRAINT "asset_maintenance_status_before"
    CHECK ("out_of_service" = ("status_before" IS NOT NULL));

CREATE UNIQUE INDEX "asset_maintenance_one_out_of_service"
  ON "asset_maintenance" ("asset_id") WHERE "status" = 'OPEN' AND "out_of_service";

-- Laboratories ----------------------------------------------------------------

ALTER TABLE "laboratories"
  ADD CONSTRAINT "laboratories_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  ADD CONSTRAINT "laboratories_capacity" CHECK ("capacity" BETWEEN 0 AND 1000);

CREATE UNIQUE INDEX "lab_devices_asset_installed_once"
  ON "lab_devices" ("asset_id") WHERE "removed_at" IS NULL;
CREATE UNIQUE INDEX "lab_devices_position_in_use"
  ON "lab_devices" ("laboratory_id", lower("position")) WHERE "removed_at" IS NULL;
ALTER TABLE "lab_devices"
  ADD CONSTRAINT "lab_devices_removal"
    CHECK (
      ("removed_at" IS NULL) = ("removed_by_id" IS NULL)
      AND ("removed_at" IS NULL OR "removed_at" >= "installed_at")
    );

ALTER TABLE "lab_inspections"
  ADD CONSTRAINT "lab_inspections_counts"
    CHECK ("computers_working" >= 0 AND "computers_working" <= "computers_total"),
  ADD CONSTRAINT "lab_inspections_notes"
    CHECK ("result" = 'PASS' OR COALESCE(btrim("notes"), '') <> '');

ALTER TABLE "lab_usages"
  ADD CONSTRAINT "lab_usages_period" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "lab_usages_attendees" CHECK ("attendee_count" >= 0),
  ADD CONSTRAINT "lab_usages_cancellation"
    CHECK (("cancelled_at" IS NULL) = ("cancelled_by_id" IS NULL)),
  -- btree_gist was installed in Phase 3. Back-to-back sessions are allowed.
  ADD CONSTRAINT "lab_usages_no_overlap"
    EXCLUDE USING gist ("laboratory_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&)
    WHERE ("cancelled_at" IS NULL);

-- Infrastructure --------------------------------------------------------------

ALTER TABLE "infrastructure_systems"
  ADD CONSTRAINT "infrastructure_systems_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  ADD CONSTRAINT "infrastructure_systems_not_own_host" CHECK ("host_system_id" <> "id");

ALTER TABLE "ip_subnets"
  ADD CONSTRAINT "ip_subnets_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  -- The cast rejects text that is not a network address (host bits set).
  ADD CONSTRAINT "ip_subnets_cidr" CHECK ("cidr"::cidr IS NOT NULL),
  ADD CONSTRAINT "ip_subnets_vlan" CHECK ("vlan_id" IS NULL OR "vlan_id" BETWEEN 1 AND 4094),
  ADD CONSTRAINT "ip_subnets_gateway" CHECK ("gateway" IS NULL OR "gateway" << ("cidr"::inet)),
  ADD CONSTRAINT "ip_subnets_no_overlap"
    EXCLUDE USING gist ((("cidr")::inet) inet_ops WITH &&);

CREATE UNIQUE INDEX "ip_addresses_in_use_once"
  ON "ip_addresses" ("address") WHERE "released_at" IS NULL;
ALTER TABLE "ip_addresses"
  ADD CONSTRAINT "ip_addresses_single_host" CHECK (masklen("address") = CASE family("address") WHEN 4 THEN 32 ELSE 128 END),
  ADD CONSTRAINT "ip_addresses_release"
    CHECK (("released_at" IS NULL) = ("released_by_id" IS NULL));

CREATE FUNCTION "ip_address_within_subnet"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "ip_subnets" WHERE "id" = NEW."subnet_id" AND NEW."address" <<= ("cidr"::inet)
  ) THEN
    RAISE EXCEPTION 'address is outside its subnet';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ip_addresses_within_subnet"
  BEFORE INSERT OR UPDATE OF "address", "subnet_id" ON "ip_addresses"
  FOR EACH ROW EXECUTE FUNCTION "ip_address_within_subnet"();

ALTER TABLE "infrastructure_incidents"
  ADD CONSTRAINT "infrastructure_incidents_resolution"
    CHECK (
      ("status" IN ('RESOLVED', 'CLOSED')) = ("resolved_at" IS NOT NULL)
      AND ("resolved_at" IS NULL OR "resolved_at" >= "occurred_at")
      AND ("status" NOT IN ('RESOLVED', 'CLOSED') OR COALESCE(btrim("resolution"), '') <> '')
    ),
  ADD CONSTRAINT "infrastructure_incidents_closure"
    CHECK (
      ("status" = 'CLOSED') = ("closed_at" IS NOT NULL)
      AND ("status" <> 'CLOSED' OR COALESCE(btrim("root_cause"), '') <> '')
    );

ALTER TABLE "infrastructure_maintenance"
  ADD CONSTRAINT "infrastructure_maintenance_cost" CHECK ("cost" IS NULL OR "cost" >= 0),
  ADD CONSTRAINT "infrastructure_maintenance_dates"
    CHECK ("completed_on" IS NULL OR "completed_on" >= "started_on"),
  ADD CONSTRAINT "infrastructure_maintenance_closure"
    CHECK (
      ("status" = 'OPEN') = ("closed_at" IS NULL)
      AND ("closed_at" IS NULL) = ("closed_by_id" IS NULL)
      AND (
        "status" <> 'COMPLETED'
        OR ("completed_on" IS NOT NULL AND COALESCE(btrim("result"), '') <> '')
      )
    );

-- History -----------------------------------------------------------------------

-- "work_reject_history_change" was created in Phase 4.
CREATE TRIGGER "ticket_histories_append_only"
  BEFORE UPDATE OR DELETE ON "ticket_histories"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();
CREATE TRIGGER "ticket_comments_append_only"
  BEFORE UPDATE OR DELETE ON "ticket_comments"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();
CREATE TRIGGER "asset_transfers_append_only"
  BEFORE UPDATE OR DELETE ON "asset_transfers"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();
CREATE TRIGGER "asset_status_history_append_only"
  BEFORE UPDATE OR DELETE ON "asset_status_history"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();
CREATE TRIGGER "lab_inspections_append_only"
  BEFORE UPDATE OR DELETE ON "lab_inspections"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();
CREATE TRIGGER "infrastructure_incident_updates_append_only"
  BEFORE UPDATE OR DELETE ON "infrastructure_incident_updates"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();

-- Finished records can no longer be rewritten or removed.
CREATE FUNCTION "service_protect_finished"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD."status"::text = ANY (TG_ARGV) THEN
    RAISE EXCEPTION '% record is immutable', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "asset_maintenance_immutable"
  BEFORE UPDATE OR DELETE ON "asset_maintenance"
  FOR EACH ROW EXECUTE FUNCTION "service_protect_finished"('COMPLETED', 'CANCELLED');
CREATE TRIGGER "infrastructure_maintenance_immutable"
  BEFORE UPDATE OR DELETE ON "infrastructure_maintenance"
  FOR EACH ROW EXECUTE FUNCTION "service_protect_finished"('COMPLETED', 'CANCELLED');
CREATE TRIGGER "infrastructure_incidents_immutable"
  BEFORE UPDATE OR DELETE ON "infrastructure_incidents"
  FOR EACH ROW EXECUTE FUNCTION "service_protect_finished"('CLOSED', 'CANCELLED');
CREATE TRIGGER "tickets_immutable"
  BEFORE UPDATE OR DELETE ON "tickets"
  FOR EACH ROW EXECUTE FUNCTION "service_protect_finished"('CLOSED', 'CANCELLED');
