-- Phase 6 — integrity rules Prisma's schema language cannot express (ADR-0008).

-- Budget ----------------------------------------------------------------------

ALTER TABLE "budget_categories"
  ADD CONSTRAINT "budget_categories_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');

ALTER TABLE "budget_plans"
  ADD CONSTRAINT "budget_plans_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  ADD CONSTRAINT "budget_plans_total" CHECK ("total_amount" > 0),
  ADD CONSTRAINT "budget_plans_funding_name"
    CHECK (("funding_source" = 'OTHER') = (COALESCE(btrim("funding_source_name"), '') <> ''));

ALTER TABLE "budget_items"
  ADD CONSTRAINT "budget_items_balance"
    CHECK ("spent_amount" >= 0 AND "spent_amount" <= "allocated_amount");

ALTER TABLE "budget_transactions"
  ADD CONSTRAINT "budget_transactions_amount" CHECK ("amount" > 0),
  ADD CONSTRAINT "budget_transactions_reversal"
    CHECK (("type" = 'REVERSAL') = ("reverses_id" IS NOT NULL)),
  ADD CONSTRAINT "budget_transactions_transfer"
    CHECK (("type" IN ('TRANSFER_IN', 'TRANSFER_OUT')) = ("transfer_id" IS NOT NULL)),
  ADD CONSTRAINT "budget_transactions_document"
    CHECK ("type" <> 'EXPENDITURE' OR COALESCE(btrim("document_no"), '') <> ''),
  ADD CONSTRAINT "budget_transactions_description" CHECK (btrim("description") <> '');

-- Balances change only as a consequence of a ledger entry: a direct statement
-- runs at trigger depth 1, the ledger trigger's update at depth 2.
CREATE FUNCTION "budget_guard_item"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."allocated_amount" <> 0 OR NEW."spent_amount" <> 0 THEN
      RAISE EXCEPTION 'budget item balances start at zero';
    END IF;
  ELSE
    IF NEW."plan_id" <> OLD."plan_id" THEN
      RAISE EXCEPTION 'a budget item cannot move to another plan';
    END IF;
    IF pg_trigger_depth() < 2
      AND (NEW."allocated_amount" <> OLD."allocated_amount"
        OR NEW."spent_amount" <> OLD."spent_amount") THEN
      RAISE EXCEPTION 'budget item balances are maintained by the ledger';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "budget_items_guard"
  BEFORE INSERT OR UPDATE ON "budget_items"
  FOR EACH ROW EXECUTE FUNCTION "budget_guard_item"();

CREATE FUNCTION "budget_apply_transaction"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  plan "budget_plans"%ROWTYPE;
  allocated_delta numeric := 0;
  spent_delta numeric := 0;
BEGIN
  -- The plan row serialises every change to its ceiling and its items.
  SELECT p.* INTO plan
    FROM "budget_plans" p
    JOIN "budget_items" i ON i."plan_id" = p."id"
   WHERE i."id" = NEW."item_id"
     FOR UPDATE OF p;

  IF NEW."type" IN ('EXPENDITURE', 'REVERSAL') THEN
    IF plan."status" <> 'ACTIVE' THEN
      RAISE EXCEPTION 'spending requires an active budget plan';
    END IF;
  ELSIF plan."status" NOT IN ('DRAFT', 'ACTIVE') THEN
    RAISE EXCEPTION 'the budget plan is closed to allocation';
  END IF;

  IF NEW."type" = 'REVERSAL' AND NOT EXISTS (
    SELECT 1 FROM "budget_transactions"
     WHERE "id" = NEW."reverses_id" AND "type" = 'EXPENDITURE'
       AND "item_id" = NEW."item_id" AND "amount" = NEW."amount"
  ) THEN
    RAISE EXCEPTION 'a reversal must cancel one expenditure of the same item in full';
  END IF;

  CASE NEW."type"
    WHEN 'ALLOCATION', 'TRANSFER_IN' THEN allocated_delta := NEW."amount";
    WHEN 'REDUCTION', 'TRANSFER_OUT' THEN allocated_delta := -NEW."amount";
    WHEN 'EXPENDITURE' THEN spent_delta := NEW."amount";
    WHEN 'REVERSAL' THEN spent_delta := -NEW."amount";
  END CASE;

  -- "budget_items_balance" rejects overspending and over-reduction here.
  UPDATE "budget_items"
     SET "allocated_amount" = "allocated_amount" + allocated_delta,
         "spent_amount" = "spent_amount" + spent_delta,
         "updated_at" = CURRENT_TIMESTAMP
   WHERE "id" = NEW."item_id";

  IF allocated_delta > 0 AND (
    SELECT SUM("allocated_amount") FROM "budget_items" WHERE "plan_id" = plan."id"
  ) > plan."total_amount" THEN
    RAISE EXCEPTION 'allocation exceeds the budget plan ceiling';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "budget_transactions_apply"
  BEFORE INSERT ON "budget_transactions"
  FOR EACH ROW EXECUTE FUNCTION "budget_apply_transaction"();

-- A transfer is two matching legs within one plan; checked at commit.
CREATE FUNCTION "budget_check_transfer"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM "budget_transactions" t
      JOIN "budget_items" i ON i."id" = t."item_id"
     WHERE t."transfer_id" = NEW."transfer_id"
    HAVING COUNT(*) = 2
       AND COUNT(*) FILTER (WHERE t."type" = 'TRANSFER_OUT') = 1
       AND COUNT(*) FILTER (WHERE t."type" = 'TRANSFER_IN') = 1
       AND MIN(t."amount") = MAX(t."amount")
       AND COUNT(DISTINCT i."plan_id") = 1
       AND COUNT(DISTINCT t."item_id") = 2
  ) THEN
    RAISE EXCEPTION 'unbalanced budget transfer';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "budget_transactions_transfer_balanced"
  AFTER INSERT ON "budget_transactions"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW."transfer_id" IS NOT NULL)
  EXECUTE FUNCTION "budget_check_transfer"();

CREATE FUNCTION "budget_guard_plan"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  allocated numeric;
  spent numeric;
BEGIN
  SELECT COALESCE(SUM("allocated_amount"), 0), COALESCE(SUM("spent_amount"), 0)
    INTO allocated, spent
    FROM "budget_items" WHERE "plan_id" = NEW."id";

  IF NEW."total_amount" < allocated THEN
    RAISE EXCEPTION 'the budget ceiling cannot drop below the allocated amount';
  END IF;
  IF NEW."status" = 'CANCELLED' AND OLD."status" <> 'CANCELLED' AND spent <> 0 THEN
    RAISE EXCEPTION 'a budget plan with expenditure cannot be cancelled';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "budget_plans_guard"
  BEFORE UPDATE ON "budget_plans"
  FOR EACH ROW EXECUTE FUNCTION "budget_guard_plan"();

-- "work_reject_history_change" was created in Phase 4.
CREATE TRIGGER "budget_transactions_append_only"
  BEFORE UPDATE OR DELETE ON "budget_transactions"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();

-- Workload --------------------------------------------------------------------

ALTER TABLE "workload_categories"
  ADD CONSTRAINT "workload_categories_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');
ALTER TABLE "workload_groups"
  ADD CONSTRAINT "workload_groups_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');
ALTER TABLE "workload_items"
  ADD CONSTRAINT "workload_items_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  ADD CONSTRAINT "workload_items_score" CHECK ("score_per_unit" >= 0),
  ADD CONSTRAINT "workload_items_evidence" CHECK ("min_evidence_count" BETWEEN 0 AND 10);

ALTER TABLE "workload_periods"
  ADD CONSTRAINT "workload_periods_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  ADD CONSTRAINT "workload_periods_dates" CHECK ("end_date" >= "start_date");

ALTER TABLE "workload_records"
  ADD CONSTRAINT "workload_records_quantity" CHECK ("quantity" > 0),
  ADD CONSTRAINT "workload_records_score"
    CHECK ("score_per_unit" >= 0 AND "total_score" = round("quantity" * "score_per_unit", 2)),
  ADD CONSTRAINT "workload_records_verification"
    CHECK (("status" = 'VERIFIED') = ("verified_at" IS NOT NULL)),
  ADD CONSTRAINT "workload_records_submission"
    CHECK (
      "status" NOT IN ('SUBMITTED', 'RETURNED', 'VERIFIED', 'REJECTED')
      OR ("submitted_at" IS NOT NULL AND "submission_round" > 0)
    );

-- Finished records stay as verified; no record is ever deleted.
CREATE TRIGGER "workload_records_immutable"
  BEFORE UPDATE OR DELETE ON "workload_records"
  FOR EACH ROW EXECUTE FUNCTION "service_protect_finished"('VERIFIED', 'REJECTED', 'CANCELLED');

ALTER TABLE "workload_approvals"
  ADD CONSTRAINT "workload_approvals_decision"
    CHECK (
      ("status" = 'PENDING') = ("decided_at" IS NULL)
      AND ("decided_at" IS NULL) = ("decided_by_id" IS NULL)
      AND ("status" NOT IN ('RETURNED', 'REJECTED') OR COALESCE(btrim("comment"), '') <> '')
    ),
  ADD CONSTRAINT "workload_approvals_not_self" CHECK ("decided_by_id" <> "submitted_by_id"),
  ADD CONSTRAINT "workload_approvals_evidence" CHECK ("evidence_count" >= 0);

CREATE UNIQUE INDEX "workload_approvals_one_pending"
  ON "workload_approvals" ("record_id") WHERE "status" = 'PENDING';

CREATE TRIGGER "workload_approvals_immutable"
  BEFORE UPDATE OR DELETE ON "workload_approvals"
  FOR EACH ROW EXECUTE FUNCTION "service_protect_finished"('VERIFIED', 'RETURNED', 'REJECTED');

ALTER TABLE "workload_evidences"
  ADD CONSTRAINT "workload_evidences_size" CHECK ("size_bytes" > 0),
  ADD CONSTRAINT "workload_evidences_sha256" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "workload_evidences_deletion"
    CHECK (("deleted_at" IS NULL) = ("deleted_by_id" IS NULL));

-- Evidence is what the verifier saw: it can only change while the record is open
-- to its owner, and the only permitted change is a single soft delete.
CREATE FUNCTION "workload_guard_evidence"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  record_status "workload_record_status";
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'workload evidence is never deleted';
  END IF;

  SELECT "status" INTO record_status
    FROM "workload_records" WHERE "id" = NEW."record_id" FOR SHARE;
  IF record_status NOT IN ('DRAFT', 'RETURNED') THEN
    RAISE EXCEPTION 'evidence is locked while the record is submitted or finished';
  END IF;

  IF TG_OP = 'UPDATE' AND (
    OLD."deleted_at" IS NOT NULL
    OR (to_jsonb(NEW) - 'deleted_at' - 'deleted_by_id')
       <> (to_jsonb(OLD) - 'deleted_at' - 'deleted_by_id')
  ) THEN
    RAISE EXCEPTION 'workload evidence cannot be rewritten';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "workload_evidences_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "workload_evidences"
  FOR EACH ROW EXECUTE FUNCTION "workload_guard_evidence"();
