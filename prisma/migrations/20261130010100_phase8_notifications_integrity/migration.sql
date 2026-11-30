-- Phase 8 integrity rules (ADR-0010). Services check these first to give clear
-- messages; PostgreSQL enforces them even if a service is bypassed.

-- Notifications --------------------------------------------------------------------

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_text"
    CHECK (btrim("title") <> '' AND btrim("body") <> ''),
  -- A path inside the application: one leading slash, never protocol-relative.
  ADD CONSTRAINT "notifications_internal_link"
    CHECK ("link_path" ~ '^/([A-Za-z0-9_-][A-Za-z0-9_/?=&.-]*)?$');

CREATE FUNCTION "notification_protect_content"() RETURNS trigger AS $$
BEGIN
  IF to_jsonb(NEW) - 'read_at' IS DISTINCT FROM to_jsonb(OLD) - 'read_at' THEN
    RAISE EXCEPTION 'notification is immutable except for read_at' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "notifications_immutable"
  BEFORE UPDATE ON "notifications"
  FOR EACH ROW EXECUTE FUNCTION "notification_protect_content"();

-- Email outbox ---------------------------------------------------------------------

ALTER TABLE "notification_deliveries"
  ADD CONSTRAINT "notification_deliveries_attempts" CHECK ("attempts" >= 0),
  ADD CONSTRAINT "notification_deliveries_sent"
    CHECK (("status" = 'SENT') = ("sent_at" IS NOT NULL)),
  ADD CONSTRAINT "notification_deliveries_claim"
    CHECK (("status" = 'SENDING') = ("locked_at" IS NOT NULL));

-- API tokens -------------------------------------------------------------------------

ALTER TABLE "api_tokens"
  ADD CONSTRAINT "api_tokens_name" CHECK (btrim("name") <> ''),
  ADD CONSTRAINT "api_tokens_hash" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "api_tokens_scopes" CHECK (
    cardinality("scopes") > 0
    AND "scopes" <@ ARRAY['profile:read', 'tickets:read', 'tickets:create', 'tasks:read']::varchar[]
  ),
  ADD CONSTRAINT "api_tokens_lifetime" CHECK (
    "expires_at" > "created_at" AND "expires_at" <= "created_at" + INTERVAL '366 days'
  ),
  ADD CONSTRAINT "api_tokens_revocation"
    CHECK (("revoked_at" IS NULL) = ("revoked_by_id" IS NULL));

-- Only usage and a one-way revocation may change after a token is issued.
CREATE FUNCTION "api_token_protect"() RETURNS trigger AS $$
BEGIN
  IF to_jsonb(NEW) - 'last_used_at' - 'revoked_at' - 'revoked_by_id'
       IS DISTINCT FROM to_jsonb(OLD) - 'last_used_at' - 'revoked_at' - 'revoked_by_id'
     OR (OLD."revoked_at" IS NOT NULL
         AND (NEW."revoked_at" IS DISTINCT FROM OLD."revoked_at"
              OR NEW."revoked_by_id" IS DISTINCT FROM OLD."revoked_by_id")) THEN
    RAISE EXCEPTION 'api token is immutable' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "api_tokens_immutable"
  BEFORE UPDATE ON "api_tokens"
  FOR EACH ROW EXECUTE FUNCTION "api_token_protect"();
