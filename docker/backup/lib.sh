# Shared by the backup, restore and verification scripts (ADR-0011).
# Sourced, never run. Messages must not contain secrets.

BACKUP_DIR="${BACKUP_DIR:-/backups}"
FILES_DIR="${BACKUP_FILES_DIR:-/app/storage}"

# Files that hold no user data.
EXCLUDED_PREFIX="health"

log() {
  printf '{"time":"%s","app":"sru-ccms-backup","level":"%s","msg":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2"
}

die() {
  log error "$1" >&2
  exit 1
}

utc_now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

require() {
  eval "value=\${$1:-}"
  [ -n "$value" ] || die "$1 is required"
}

# storage_driver: the same rule as the application (src/lib/storage/config.ts).
storage_driver() {
  if [ -n "${STORAGE_DRIVER:-}" ]; then
    echo "$STORAGE_DRIVER"
  elif [ -n "${S3_BUCKET:-}" ]; then
    echo s3
  else
    die "STORAGE_DRIVER is required"
  fi
}

# rclone remotes are described through the environment, so no config file holds keys.
configure_remote() {
  # $1 remote name, $2 endpoint, $3 region, $4 access key, $5 secret, $6 path style
  prefix="RCLONE_CONFIG_$(echo "$1" | tr '[:lower:]' '[:upper:]')"
  export "${prefix}_TYPE=s3"
  if [ -n "$2" ]; then
    export "${prefix}_PROVIDER=Other"
    export "${prefix}_ENDPOINT=$2"
  else
    export "${prefix}_PROVIDER=AWS"
  fi
  export "${prefix}_REGION=${3:-us-east-1}"
  if [ -n "$4" ]; then
    export "${prefix}_ACCESS_KEY_ID=$4"
    export "${prefix}_SECRET_ACCESS_KEY=$5"
  else
    export "${prefix}_ENV_AUTH=true"
  fi
  export "${prefix}_FORCE_PATH_STYLE=${6:-false}"
  export "${prefix}_NO_CHECK_BUCKET=true"
}

configure_source_remote() {
  require S3_BUCKET
  configure_remote src "${S3_ENDPOINT:-}" "${S3_REGION:-}" \
    "${S3_ACCESS_KEY_ID:-}" "${S3_SECRET_ACCESS_KEY:-}" "${S3_FORCE_PATH_STYLE:-false}"
}

offsite_enabled() { [ -n "${BACKUP_OFFSITE_BUCKET:-}" ]; }

configure_offsite_remote() {
  require BACKUP_OFFSITE_ACCESS_KEY_ID
  require BACKUP_OFFSITE_SECRET_ACCESS_KEY
  configure_remote off "${BACKUP_OFFSITE_ENDPOINT:-}" "${BACKUP_OFFSITE_REGION:-}" \
    "$BACKUP_OFFSITE_ACCESS_KEY_ID" "$BACKUP_OFFSITE_SECRET_ACCESS_KEY" \
    "${BACKUP_OFFSITE_FORCE_PATH_STYLE:-false}"
}

offsite_path() {
  echo "off:${BACKUP_OFFSITE_BUCKET}/${BACKUP_OFFSITE_PREFIX:-sru-ccms}"
}

# Off-site copies leave the machine, so they are encrypted unless explicitly refused.
check_offsite_settings() {
  offsite_enabled || return 0
  configure_offsite_remote
  if [ -z "${BACKUP_AGE_RECIPIENT:-}" ] &&
    [ "${BACKUP_OFFSITE_ALLOW_UNENCRYPTED:-false}" != "true" ]; then
    die "BACKUP_AGE_RECIPIENT is required for off-site copies"
  fi
}

# Exact row count of every table, as "table|rows". Used before and after a restore.
COUNT_ROWS_SQL="SELECT format('%s|%s', c.relname,
  (xpath('/row/n/text()',
    query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname), false, true, '')))[1])
FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
WHERE s.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname COLLATE \"C\";"

# Every stored file the database refers to, as "sha256  storage_key".
REFERENCED_FILES_SQL="SELECT sha256 || '  ' || storage_key FROM (
  SELECT sha256, storage_key FROM attachments
  UNION ALL SELECT sha256, storage_key FROM ticket_attachments
  UNION ALL SELECT sha256, storage_key FROM workload_evidences
) files ORDER BY storage_key COLLATE \"C\";"

# record_status KEY JSON — what GET /api/ops/status reads.
record_status() {
  psql "$BACKUP_DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -v key="$1" -v value="$2" >/dev/null <<'SQL'
INSERT INTO system_settings (id, key, value, description, updated_at)
VALUES (uuidv7(), :'key', :'value'::jsonb, 'สถานะการสำรองข้อมูล (เขียนโดยบริการ backup)', now())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
SQL
}

# database_url_for NAME — the same server and account, another database.
database_url_for() {
  echo "${BACKUP_DATABASE_URL%/*}/$1"
}

latest_backup() {
  # Names are UTC timestamps, so the last one sorted is the newest.
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*T[0-9]*Z' |
    LC_ALL=C sort | tail -n 1
}
