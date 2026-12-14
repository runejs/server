#!/bin/bash
# Runs on the Docker host, nightly from henning's crontab: archives the saves and quest canon volumes into
# /opt/runejs/backups and keeps 14 days. The volumes hold teammates' progress and the canon between canon.sh pulls,
# and the host takes no snapshots.
#   50 2 * * * /opt/runejs/app/deploy/host/backup.sh >> /opt/runejs/backups/backup.log 2>&1
set -euo pipefail
backups=/opt/runejs/backups
mkdir -p "$backups"
docker run --rm --label wud.watch=false --user "$(id -u):$(id -g)" -v runejs_saves:/s:ro -v runejs_quests:/q:ro -v "$backups":/b alpine:3.22 \
    tar czf "/b/runejs-$(date +%F).tgz" /s /q
find "$backups" -name 'runejs-*.tgz' -mtime +14 -delete
echo "$(date -Iseconds) backed up to $backups/runejs-$(date +%F).tgz"
