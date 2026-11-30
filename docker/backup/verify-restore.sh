#!/bin/sh
# Proves that a backup can be restored: restores it into a scratch database and
# a scratch directory, compares row counts and attachment checksums, then
# removes both. The result is recorded for GET /api/ops/status.
#
#   verify-restore.sh [backup directory]     (default: the newest set)
set -eu
. "$(dirname "$0")/lib.sh"

require BACKUP_DATABASE_URL
set_dir="${1:-$(latest_backup)}"
[ -n "$set_dir" ] && [ -d "$set_dir" ] || die "there is no backup to verify"
name=$(basename "$set_dir")

scratch_db="restore_check_$(date +%s)_$$"
scratch_files=$(mktemp -d)
ok=false
finish() {
  rm -rf "$scratch_files"
  psql "$BACKUP_DATABASE_URL" -X -q -c "DROP DATABASE IF EXISTS \"$scratch_db\" WITH (FORCE)" \
    >/dev/null || log error "cannot drop $scratch_db"
  record_status ops.restore_check.last \
    "{\"at\":\"$(utc_now)\",\"name\":\"$name\",\"ok\":$ok}" || log error "cannot record the result"
  [ "$ok" = "true" ] || log error "restore check of $name failed"
}
trap finish EXIT

psql "$BACKUP_DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$scratch_db\"" >/dev/null

RESTORE_DATABASE_URL=$(database_url_for "$scratch_db") \
  RESTORE_FILES_DIR="$scratch_files" \
  RESTORE_TO_S3=false \
  "$(dirname "$0")/restore.sh" "$set_dir"

ok=true
log info "restore check of $name passed"
