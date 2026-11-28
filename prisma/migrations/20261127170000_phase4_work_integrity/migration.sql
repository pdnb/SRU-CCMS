-- Phase 4 — integrity rules Prisma's schema language cannot express.

ALTER TABLE "work_plans"
  ADD CONSTRAINT "work_plans_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$');

ALTER TABLE "projects"
  ADD CONSTRAINT "projects_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  ADD CONSTRAINT "projects_date_range"
    CHECK ("end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date");

ALTER TABLE "approval_workflows"
  ADD CONSTRAINT "approval_workflows_code_format" CHECK ("code" ~ '^[A-Z][A-Z0-9_-]{1,31}$'),
  ADD CONSTRAINT "approval_workflows_default_active" CHECK (NOT "is_default" OR "is_active");

CREATE UNIQUE INDEX "approval_workflows_single_default"
  ON "approval_workflows" ("is_default") WHERE "is_default";

ALTER TABLE "approval_workflow_steps"
  ADD CONSTRAINT "approval_workflow_steps_order" CHECK ("step_order" BETWEEN 1 AND 5),
  ADD CONSTRAINT "approval_workflow_steps_role"
    CHECK (("approver_type" = 'ROLE') = ("role_id" IS NOT NULL));

ALTER TABLE "tasks"
  ADD CONSTRAINT "tasks_progress_range" CHECK ("progress" BETWEEN 0 AND 100),
  ADD CONSTRAINT "tasks_date_range"
    CHECK ("due_date" IS NULL OR "start_date" IS NULL OR "due_date" >= "start_date"),
  ADD CONSTRAINT "tasks_evidence_range" CHECK ("min_evidence_count" BETWEEN 0 AND 20),
  ADD CONSTRAINT "tasks_submission_round" CHECK ("submission_round" >= 0),
  ADD CONSTRAINT "tasks_completion_consistency"
    CHECK (
      ("status" = 'COMPLETED') = ("completed_at" IS NOT NULL)
      AND ("completed_at" IS NULL) = ("completed_by_id" IS NULL)
    ),
  ADD CONSTRAINT "tasks_cancellation_consistency"
    CHECK (("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL));

-- One current assignment per person, and one current primary per task.
CREATE UNIQUE INDEX "task_assignees_active_person"
  ON "task_assignees" ("task_id", "personnel_id") WHERE "removed_at" IS NULL;
CREATE UNIQUE INDEX "task_assignees_active_primary"
  ON "task_assignees" ("task_id") WHERE "removed_at" IS NULL AND "is_primary";

ALTER TABLE "task_assignees"
  ADD CONSTRAINT "task_assignees_removal"
    CHECK (("removed_at" IS NULL) = ("removed_by_id" IS NULL));

ALTER TABLE "task_dependencies"
  ADD CONSTRAINT "task_dependencies_not_self" CHECK ("task_id" <> "depends_on_task_id");

ALTER TABLE "task_updates"
  ADD CONSTRAINT "task_updates_progress_range"
    CHECK ("progress_before" BETWEEN 0 AND 100 AND "progress_after" BETWEEN 0 AND 100);

ALTER TABLE "task_approvals"
  ADD CONSTRAINT "task_approvals_decision"
    CHECK (
      CASE "status"
        WHEN 'APPROVED' THEN "decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL
        WHEN 'RETURNED' THEN "decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL
          AND COALESCE(btrim("comment"), '') <> ''
        WHEN 'PENDING' THEN "decided_by_id" IS NULL AND "decided_at" IS NULL
        ELSE "decided_by_id" IS NULL
      END
    ),
  ADD CONSTRAINT "task_approvals_role"
    CHECK (("approver_type" = 'ROLE') = ("role_code" IS NOT NULL));

ALTER TABLE "attachments"
  ADD CONSTRAINT "attachments_size" CHECK ("size_bytes" > 0),
  ADD CONSTRAINT "attachments_sha256" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "attachments_deletion"
    CHECK (("deleted_at" IS NULL) = ("deleted_by_id" IS NULL));

-- Audit history: no row may be rewritten or removed.
CREATE FUNCTION "work_reject_history_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "task_status_history_append_only"
  BEFORE UPDATE OR DELETE ON "task_status_history"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();
CREATE TRIGGER "task_updates_append_only"
  BEFORE UPDATE OR DELETE ON "task_updates"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();
CREATE TRIGGER "task_comments_append_only"
  BEFORE UPDATE OR DELETE ON "task_comments"
  FOR EACH ROW EXECUTE FUNCTION "work_reject_history_change"();

CREATE FUNCTION "work_protect_approval"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD."status" <> 'PENDING' THEN
    RAISE EXCEPTION 'approval record is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "task_approvals_immutable"
  BEFORE UPDATE OR DELETE ON "task_approvals"
  FOR EACH ROW EXECUTE FUNCTION "work_protect_approval"();
