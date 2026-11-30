#!/bin/sh
# Restores a backup set into an EMPTY database and an EMPTY attachment target.
# It never drops or overwrites anything.
#
#   restore.sh <backup directory | offsite:NAME>
#
# RESTORE_DATABASE_URL    target database (owner account), required
# RESTORE_FILES_DIR       target directory when the set is restored to disk
# RESTORE_TO_S3=true      upload attachments to the bucket in S3_* instead
# BACKUP_AGE_IDENTITY_FILE  private key, only for encrypted (off-site) sets
#
# Afterwards run the release job: it applies newer migrations and grants the
# application account its privileges again (they are not part of the restore).
set -eu
. "$(dirname "$0")/lib.sh"

[ $# -eq 1 ] || die "usage: restore.sh <backup directory | offsite:NAME>"
require RESTORE_DATABASE_URL
to_s3="${RESTORE_TO_S3:-false}"
[ "$to_s3" = "true" ] || require RESTORE_FILES_DIR

umask 077
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir "$scratch/set" "$scratch/plain"

case "$1" in
  offsite:*)
    offsite_enabled || die "off-site storage is not configured"
    configure_offsite_remote
    rclone copy "$(offsite_path)/${1#offsite:}" "$scratch/set" --quiet
    ;;
  *)
    [ -d "$1" ] || die "backup set $1 does not exist"
    cp "$1"/* "$scratch/set/"
    ;;
esac

[ -f "$scratch/set/SHA256SUMS" ] || die "the set has no checksum list"
(cd "$scratch/set" && sha256sum -c SHA256SUMS >/dev/null 2>&1) ||
  die "checksum mismatch: the backup set is damaged or was altered"

for part in db.dump files.tar; do
  if [ -f "$scratch/set/$part.age" ]; then
    require BACKUP_AGE_IDENTITY_FILE
    age --decrypt --identity "$BACKUP_AGE_IDENTITY_FILE" --output "$scratch/plain/$part" \
      "$scratch/set/$part.age" || die "cannot decrypt $part"
  else
    [ -f "$scratch/set/$part" ] || die "the set is missing $part"
    cp "$scratch/set/$part" "$scratch/plain/$part"
  fi
done

# Check every target before writing to any of them.
tables=$(psql "$RESTORE_DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1 \
  -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")
[ "$tables" = "0" ] || die "the target database is not empty"

if [ "$to_s3" = "true" ]; then
  configure_source_remote
  existing=$(rclone lsf "src:$S3_BUCKET" -R --files-only --exclude "/$EXCLUDED_PREFIX/**")
  [ -z "$existing" ] || die "the target bucket is not empty"
else
  mkdir -p "$RESTORE_FILES_DIR"
  existing=$(find "$RESTORE_FILES_DIR" -type f -not -path "$RESTORE_FILES_DIR/$EXCLUDED_PREFIX/*" | head -n 1)
  [ -z "$existing" ] || die "the target file directory is not empty"
fi

log info "restoring the database"
pg_restore --dbname="$RESTORE_DATABASE_URL" --no-owner --no-privileges \
  --exit-on-error --single-transaction "$scratch/plain/db.dump"

echo "$COUNT_ROWS_SQL" |
  psql "$RESTORE_DATABASE_URL" -X -q -A -t -v ON_ERROR_STOP=1 >"$scratch/restored-counts.tsv"
cmp -s "$scratch/set/counts.tsv" "$scratch/restored-counts.tsv" ||
  die "row counts differ from the backup"

log info "restoring attachments"
mkdir "$scratch/files"
tar -C "$scratch/files" -xf "$scratch/plain/files.tar"
if [ -s "$scratch/set/referenced.tsv" ]; then
  (cd "$scratch/files" && sha256sum -c "$scratch/set/referenced.tsv" >/dev/null 2>&1) ||
    die "attachments are missing from the backup or differ from the database"
fi

if [ "$to_s3" = "true" ]; then
  rclone copy "$scratch/files" "src:$S3_BUCKET" --quiet
  rclone check "$scratch/files" "src:$S3_BUCKET" --one-way --quiet
else
  cp -R "$scratch/files/." "$RESTORE_FILES_DIR/"
fi

log info "restore completed: $(wc -l <"$scratch/set/counts.tsv") tables, $(wc -l <"$scratch/set/referenced.tsv") attachments verified"
