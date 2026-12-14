#!/bin/bash
# The quest canon lives on the Docker host, in the server's volume: the keeper's merges are written there.
#   canon.sh pull   copies it into this checkout's data/quests/dynamic, to commit here (run before every commit)
#   canon.sh push   copies this checkout's data/quests/dynamic to the server and reloads it: only for a deliberate
#                   edit made here, right after a pull, or the server's newer canon is lost
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

id="$(container)"
[ -n "$id" ] || { echo "the runejs container is not running on $RUNEJS_HOST" >&2; exit 1; }
case "${1:-}" in
    pull)
        staging="$(mktemp -d)"
        trap 'rm -rf "$staging"' EXIT
        ssh "$RUNEJS_HOST" "docker cp '$id:/usr/src/app/data/quests/dynamic/.' -" | tar -x -C "$staging"
        rsync -a --delete "$staging/" "$repo/data/quests/dynamic/"
        git -C "$repo" status --short -- data/quests/dynamic
        ;;
    push)
        tar -C "$repo/data/quests/dynamic" -c . | ssh "$RUNEJS_HOST" "docker cp - '$id:/usr/src/app/data/quests/dynamic/'"
        # docker cp keeps this Mac's owner on the files; the server runs as node and must be able to write merges.
        ssh "$RUNEJS_HOST" "docker exec -u 0 '$id' chown -R node:node /usr/src/app/data/quests/dynamic"
        echo "Pushed. Reload it on the server with the dq_reload admin op (the runejs-quests MCP tool dq_reload)."
        ;;
    *)
        echo "usage: canon.sh pull|push" >&2
        exit 1
        ;;
esac
