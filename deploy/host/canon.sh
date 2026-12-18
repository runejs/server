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
        # When this checkout last had the server's numbers: a writable build warns when it is old (live-registry)
        touch "$repo/data/quests/dynamic/.pulled"
        git -C "$repo" status --short -- data/quests/dynamic
        ;;
    push)
        # The ids the host has handed out (ids.json), its live item edits (item-edits.json) and the items added live
        # (item-additions.json) must already be here: pushing an older copy and then restarting would forget them, and
        # saves may hold those ids. An added item may be missing here only once folded (the registry has its key).
        for file in ids.json item-edits.json item-additions.json; do
            remote="$(ssh "$RUNEJS_HOST" "docker exec '$id' cat '/usr/src/app/data/quests/dynamic/$file' 2>/dev/null" || true)"
            local_file="$repo/data/quests/dynamic/$file"
            [ -n "$remote" ] || continue
            if ! REMOTE="$remote" LOCAL_FILE="$local_file" FILE="$file" REGISTRY="$repo/data/config/item-registry.json" node -e '
                const fs = require("fs");
                const remote = JSON.parse(process.env.REMOTE);
                const local = fs.existsSync(process.env.LOCAL_FILE) ? JSON.parse(fs.readFileSync(process.env.LOCAL_FILE, "utf8")) : {};
                if (process.env.FILE === "ids.json") {
                    const missing = Object.keys(remote.items || {}).filter(key => (local.items || {})[key] !== remote.items[key]);
                    if (missing.length) { console.error("the host has ids this copy lacks: " + missing.join(", ")); process.exit(1); }
                } else if (process.env.FILE === "item-additions.json") {
                    const registry = JSON.parse(fs.readFileSync(process.env.REGISTRY, "utf8")).ids;
                    const ids = Object.keys(remote.ids || {}).filter(key => (local.ids || {})[key] !== remote.ids[key]);
                    const items = Object.keys(remote.items || {}).filter(key => !(local.items || {})[key] && registry[key] !== remote.ids[key]);
                    const aliases = Object.keys(remote.aliases || {}).filter(key => (local.aliases || {})[key] !== remote.aliases[key]);
                    if (ids.length || items.length || aliases.length) { console.error("the host has items added live this copy lacks: " + [...new Set([...ids, ...items, ...aliases])].join(", ")); process.exit(1); }
                } else if (JSON.stringify(remote) !== JSON.stringify(local)) {
                    console.error("the host has live item edits this copy does not"); process.exit(1);
                }'; then
                echo "Refusing to push $file: run canon.sh pull first." >&2
                exit 1
            fi
        done
        tar -C "$repo/data/quests/dynamic" --exclude=./.pulled -c . | ssh "$RUNEJS_HOST" "docker cp - '$id:/usr/src/app/data/quests/dynamic/'"
        # docker cp keeps this Mac's owner on the files; the server runs as node and must be able to write merges.
        ssh "$RUNEJS_HOST" "docker exec -u 0 '$id' chown -R node:node /usr/src/app/data/quests/dynamic"
        echo "Pushed. Reload it on the server with the dq_reload and items_reload admin ops (runejs-quests MCP tools of the same names)."
        ;;
    *)
        echo "usage: canon.sh pull|push" >&2
        exit 1
        ;;
esac
