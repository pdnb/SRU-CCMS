#!/bin/sh
# Creates one backup set: the database, the attachments and their checksums.
#
# The row counts and the dump come from one snapshot. Files are copied after the
# dump: the application stores a file before it commits the row that refers to
# it, under a key that is never reused, so the later copy contains every file
# the dump refers to.
set -eu
. "$(dirname "$0")/lib.sh"

require BACKUP_DATABASE_URL
check_offsite_settings
driver=$(storage_driver)
umask 077
mkdir -p "$BACKUP_DIR"

# The lock is released by the kernel, so a crash cannot leave it behind.
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || die "another backup is running"

name=$(date -u +%Y%m%dT%H%M%SZ)
export WORK="$BACKUP_DIR/.partial-$name"
published=""

finish() {
  status=$?
  rm -rf "$WORK"
  if [ "$status" -ne 0 ]; then
    reason="backup failed"
    [ -n "$published" ] && reason="off-site copy failed"
    record_status ops.backup.last_failure \
      "{\"at\":\"$(utc_now)\",\"message\":\"$reason\"}" || log error "cannot record the failure"
    log error "$reason"
  fi
}
trap finish EXIT

rm -rf "$BACKUP_DIR"/.partial-*
[ -e "$BACKUP_DIR/$name" ] && die "backup $name already exists"
mkdir "$WORK"

log info "dumping the database"
export BACKUP_DATABASE_URL
{
  cat <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS snapshot_id \gset
\setenv SNAPSHOT_ID :snapshot_id
\! pg_dump --dbname="$BACKUP_DATABASE_URL" --format=custom --snapshot="$SNAPSHOT_ID" --file="$WORK/db.dump" && touch "$WORK/.dumped"
\getenv work WORK
\set referenced :work '/referenced.tsv'
\set counts :work '/counts.tsv'
\o :referenced
SQL
  echo "$REFERENCED_FILES_SQL"
  echo '\o :counts'
  echo "$COUNT_ROWS_SQL"
  echo '\o'
  echo 'COMMIT;'
} | psql "$BACKUP_DATABASE_URL" -X -q -A -t -v ON_ERROR_STOP=1
[ -f "$WORK/.dumped" ] || die "pg_dump failed"
rm "$WORK/.dumped"
pg_restore --list "$WORK/db.dump" >/dev/null || die "the dump is not readable"

log info "copying attachments ($driver)"
case "$driver" in
  local)
    # A missing directory means a missing volume, not an empty one.
    [ -d "$FILES_DIR" ] || die "attachment directory $FILES_DIR does not exist"
    tar -C "$FILES_DIR" --exclude="./$EXCLUDED_PREFIX" -cf "$WORK/files.tar" .
    ;;
  s3)
    configure_source_remote
    mkdir "$WORK/files"
    rclone copy "src:$S3_BUCKET" "$WORK/files" --exclude "/$EXCLUDED_PREFIX/**" --quiet
    tar -C "$WORK/files" -cf "$WORK/files.tar" .
    rm -rf "$WORK/files"
    ;;
  *) die "unknown STORAGE_DRIVER" ;;
esac

{
  echo "created_at=$(utc_now)"
  echo "postgres=$(pg_dump --version | awk '{print $NF}')"
  echo "app_version=${APP_VERSION:-unknown}"
  echo "storage_driver=$driver"
} >"$WORK/meta.txt"

(cd "$WORK" && sha256sum db.dump files.tar counts.tsv referenced.tsv meta.txt >SHA256SUMS)
mv "$WORK" "$BACKUP_DIR/$name"
published="$name"
log info "backup $name written"

offsite=false
if offsite_enabled; then
  upload=$(mktemp -d "$BACKUP_DIR/.partial-offsite.XXXXXX")
  WORK="$upload"
  cp "$BACKUP_DIR/$name/counts.tsv" "$BACKUP_DIR/$name/referenced.tsv" \
    "$BACKUP_DIR/$name/meta.txt" "$upload/"
  for part in db.dump files.tar; do
    if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
      age --recipient "$BACKUP_AGE_RECIPIENT" --output "$upload/$part.age" "$BACKUP_DIR/$name/$part"
    else
      cp "$BACKUP_DIR/$name/$part" "$upload/$part"
    fi
  done
  (cd "$upload" && sha256sum ./* >SHA256SUMS)
  # The local set is good even if this fails, so record it before uploading.
  record_status ops.backup.last_success \
    "{\"at\":\"$(utc_now)\",\"name\":\"$name\",\"offsite\":false}"
  rclone copy "$upload" "$(offsite_path)/$name" --quiet
  rclone check "$upload" "$(offsite_path)/$name" --one-way --quiet
  offsite=true
  log info "off-site copy of $name verified"
fi

record_status ops.backup.last_success \
  "{\"at\":\"$(utc_now)\",\"name\":\"$name\",\"offsite\":$offsite}"

# Local retention only. Off-site expiry belongs to the bucket's lifecycle rules,
# so this account needs no permission to delete there.
days="${BACKUP_RETENTION_DAYS:-14}"
cutoff=$(date -u -d "@$(($(date +%s) - days * 86400))" +%Y%m%dT%H%M%SZ)
newest=$(basename "$(latest_backup)")
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*T[0-9]*Z' | while read -r set_dir; do
  set_name=$(basename "$set_dir")
  if [ "$set_name" != "$newest" ] &&
    [ "$(printf '%s\n%s\n' "$set_name" "$cutoff" | LC_ALL=C sort | head -n 1)" = "$set_name" ]; then
    rm -rf "$set_dir"
    log info "removed expired backup $set_name"
  fi
done
