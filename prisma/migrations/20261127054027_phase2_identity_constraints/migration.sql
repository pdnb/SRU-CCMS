-- Phase 2 — defensive check constraints that Prisma's schema language does not
-- express. Kept in a separate migration so the generated DDL stays untouched.

-- A user must be reachable by at least one identifier (username or email).
ALTER TABLE "users"
  ADD CONSTRAINT "users_identity_present"
  CHECK ("username" IS NOT NULL OR "email" IS NOT NULL);

-- Normalised identifiers: lowercase only. Application code lowercases input,
-- this constraint prevents accidental mixed-case duplicates at the DB level.
ALTER TABLE "users"
  ADD CONSTRAINT "users_username_format"
  CHECK ("username" IS NULL OR "username" ~ '^[a-z0-9._-]{3,64}$');

ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lowercase"
  CHECK ("email" IS NULL OR ("email" = lower("email") AND position('@' in "email") > 1));

ALTER TABLE "users"
  ADD CONSTRAINT "users_failed_login_attempts_nonnegative"
  CHECK ("failed_login_attempts" >= 0);

ALTER TABLE "users"
  ADD CONSTRAINT "users_session_version_nonnegative"
  CHECK ("session_version" >= 0);

ALTER TABLE "roles"
  ADD CONSTRAINT "roles_code_format"
  CHECK ("code" ~ '^[A-Z][A-Z0-9_]{1,63}$');

ALTER TABLE "permissions"
  ADD CONSTRAINT "permissions_code_format"
  CHECK ("code" ~ '^[a-z][a-z0-9_.-]{1,127}$');

ALTER TABLE "auth_accounts"
  ADD CONSTRAINT "auth_accounts_provider_lowercase"
  CHECK ("provider" = lower("provider"));

ALTER TABLE "password_reset_tokens"
  ADD CONSTRAINT "password_reset_tokens_expiry_after_creation"
  CHECK ("expires_at" > "created_at");

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_action_present"
  CHECK (length(btrim("action")) > 0);

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_entity_present"
  CHECK (length(btrim("entity_type")) > 0);
