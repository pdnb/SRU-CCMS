#!/bin/sh
# Entry point of the backup service: one backup a day at BACKUP_TIME (in TZ),
# and a restore check once a week. A new installation is backed up at once.
set -eu
. "$(dirname "$0")/lib.sh"

here=$(dirname "$0")
at="${BACKUP_TIME:-01:00}"
check_day="${BACKUP_RESTORE_CHECK_DAY:-7}" # 1 = Monday … 7 = Sunday
echo "$at" | grep -Eq '^([01][0-9]|2[0-3]):[0-5][0-9]$' || die "BACKUP_TIME must be HH:MM"

# Refuse to start with settings that would only fail at night.
require BACKUP_DATABASE_URL
check_offsite_settings
storage_driver >/dev/null
offsite_enabled || log warn "off-site storage is not configured: backups stay on this machine"

alive=/tmp/scheduler.alive
state="$BACKUP_DIR/.last-scheduled"

trap 'log info "backup scheduler stopping"; exit 0' TERM INT

run_backup() {
  touch "$alive"
  if "$here/backup.sh"; then
    date +%F >"$state"
    return 0
  fi
  return 1
}

until psql "$BACKUP_DATABASE_URL" -X -q -c 'SELECT 1 FROM system_settings LIMIT 1' >/dev/null 2>&1; do
  log info "waiting for the database schema"
  touch "$alive"
  sleep 5 &
  wait $!
done

log info "backup scheduler started (daily at $at)"

if [ -z "$(latest_backup)" ]; then
  if run_backup; then "$here/verify-restore.sh" || true; fi
fi

retry_after=0
while true; do
  touch "$alive"
  today=$(date +%F)
  now=$(date +%H:%M)
  done_today=$(cat "$state" 2>/dev/null || true)

  if [ "$done_today" != "$today" ] && [ "$(date +%s)" -ge "$retry_after" ] &&
    [ "$(printf '%s\n%s\n' "$at" "$now" | LC_ALL=C sort | head -n 1)" = "$at" ]; then
    if run_backup; then
      if [ "$(date +%u)" = "$check_day" ]; then "$here/verify-restore.sh" || true; fi
    else
      retry_after=$(($(date +%s) + 3600))
    fi
  fi

  sleep 60 &
  wait $!
done
