#!/usr/bin/env bash
# Dumps the pvpWordle database (accounts, ratings, match history) to backups/.
# Keeps the newest 14. Run it on the Pi from cron, e.g. nightly at 04:00:
#
#   0 4 * * * cd ~/pvpwordlef && ./backup-db.sh >> backups/backup.log 2>&1
#
# Restore one into the running stack:
#   gunzip -c backups/pvpwordle-YYYYMMDD-HHMMSS.sql.gz | docker compose exec -T db psql -U pvpwordle -d pvpwordle
#
# BACKUP_COPY_TO (optional): also rsync the newest dump there, e.g. a USB stick or
# another machine, so one dead SD card doesn't take the backups with it.

set -euo pipefail
cd "$(dirname "$0")"

KEEP=14
mkdir -p backups
file="backups/pvpwordle-$(date +%Y%m%d-%H%M%S).sql.gz"

docker compose exec -T db pg_dump -U pvpwordle -d pvpwordle --no-owner | gzip > "$file.tmp"
mv "$file.tmp" "$file"
echo "$(date -Is) wrote $file ($(du -h "$file" | cut -f1))"

# newest first; delete everything after the first $KEEP
ls -1t backups/pvpwordle-*.sql.gz | tail -n +$((KEEP + 1)) | xargs -r rm --

if [ -n "${BACKUP_COPY_TO:-}" ]; then
  rsync -a "$file" "$BACKUP_COPY_TO/"
  echo "$(date -Is) copied to $BACKUP_COPY_TO"
fi
