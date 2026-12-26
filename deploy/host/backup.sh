#!/bin/bash
# Runs on the Docker host, nightly from henning's crontab: archives the saves and quest canon volumes into
# /opt/runejs/backups and keeps 14 days. The volumes hold teammates' progress and the canon between canon.sh pulls,
# and the host takes no snapshots.
#   50 2 * * * /opt/runejs/app/deploy/host/backup.sh >> /opt/runejs/backups/backup.log 2>&1
#
# A SAVE THAT IS REFUSED ("Error loading your profile." at the login, "THE SAVE OF <name> CANNOT BE READ" in the log): the file is as it was found, and
# nobody comes in by that name until it is whole. The player is not in the world, so the server may run on. Keep the broken file under another name (it may
# be put right by hand, and then loses nothing), else take the last whole one out of the backups, and tell the player from which night it is:
#   cd /opt/runejs/backups && tar xzOf runejs-<date>.tgz s/<name>.json > /tmp/<name>.json && python3 -m json.tool /tmp/<name>.json > /dev/null && echo whole
#   docker run --rm --label wud.watch=false -v runejs_saves:/s -v /tmp:/t alpine:3.22 sh -c \
#       'cp /s/<name>.json /s/<name>.json.broken && cat /t/<name>.json > /s/<name>.json'
set -euo pipefail
backups=/opt/runejs/backups
mkdir -p "$backups"
docker run --rm --label wud.watch=false --user "$(id -u):$(id -g)" -v runejs_saves:/s:ro -v runejs_quests:/q:ro -v "$backups":/b alpine:3.22 \
    tar czf "/b/runejs-$(date +%F).tgz" /s /q
find "$backups" -name 'runejs-*.tgz' -mtime +14 -delete
echo "$(date -Iseconds) backed up to $backups/runejs-$(date +%F).tgz"
