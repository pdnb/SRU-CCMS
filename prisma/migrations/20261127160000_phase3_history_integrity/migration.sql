-- Phase 3 — historical integrity and Thai fiscal-year guarantees.

-- History rows must never disappear because a parent row was deleted.
ALTER TABLE "personnel_assignments" DROP CONSTRAINT "personnel_assignments_personnel_id_fkey";
ALTER TABLE "personnel_assignments" ADD CONSTRAINT "personnel_assignments_personnel_id_fkey"
  FOREIGN KEY ("personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "team_members" DROP CONSTRAINT "team_members_team_id_fkey";
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_fkey"
  FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "team_members" DROP CONSTRAINT "team_members_personnel_id_fkey";
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_personnel_id_fkey"
  FOREIGN KEY ("personnel_id") REFERENCES "personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- btree_gist is a trusted extension (PostgreSQL 13+); the database owner can create it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Periods are inclusive on both ends; a NULL end_date is an unbounded range.
ALTER TABLE "personnel_assignments"
  ADD CONSTRAINT "personnel_assignments_no_overlap"
  EXCLUDE USING gist ("personnel_id" WITH =, daterange("start_date", "end_date", '[]') WITH &&);

ALTER TABLE "team_members"
  ADD CONSTRAINT "team_members_no_overlap"
  EXCLUDE USING gist (
    "team_id" WITH =,
    "personnel_id" WITH =,
    daterange("start_date", "end_date", '[]') WITH &&
  );

ALTER TABLE "team_members"
  ADD CONSTRAINT "team_members_leader_no_overlap"
  EXCLUDE USING gist ("team_id" WITH =, daterange("start_date", "end_date", '[]') WITH &&)
  WHERE ("role" = 'LEADER');

-- A fiscal year named N (Buddhist Era) is 1 October (N-544) to 30 September (N-543).
ALTER TABLE "fiscal_years"
  ADD CONSTRAINT "fiscal_years_thai_range"
  CHECK (
    "start_date" = make_date("year" - 544, 10, 1)
    AND "end_date" = make_date("year" - 543, 9, 30)
  );

ALTER TABLE "fiscal_years"
  ADD CONSTRAINT "fiscal_years_closed_not_current"
  CHECK (NOT ("is_current" AND "is_closed"));
