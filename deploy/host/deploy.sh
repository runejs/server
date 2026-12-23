#!/bin/bash
# Deploys this checkout to the Docker host: builds dist and the client cache here, syncs them, and there (swap.sh) builds
# the image, keeps the running one as runejs:prev for a rollback, and restarts the container. Saves, quest canon and
# staging are volumes and survive; the host's config is never touched. Roll back with:
#   ssh $RUNEJS_HOST "docker tag runejs:prev runejs:local && docker compose -f $RUNEJS_HOST_DIR/compose.yaml up -d --no-build"
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

cd "$repo"
# What is synced must be what is committed: a local test build rewrites data/config's registries (another mod set or
# sequence format), and the host, whose registry is read-only, then refuses to build its cache and never starts.
dirty=$(git status --porcelain --untracked-files=no -- data mods mods.lock.json cache deploy package.json package-lock.json ':!data/saves')
if [ -n "$dirty" ] && [ "${DEPLOY_DIRTY:-}" != 1 ]; then
    echo "Refusing to deploy: synced files differ from the commit (set DEPLOY_DIRTY=1 to deploy them anyway):" >&2
    echo "$dirty" >&2
    exit 1
fi
npm run -s build

# Git mods (docs/MODS.md#remote-mods): the host's own config names them, each pinned to a full commit. They are fetched here,
# where git has the operator's credentials (ssh keys, a credential helper), their hooks compiled into dist, and the
# checkouts shipped in the image: the host never runs git and never reaches the network for a mod. The host's config
# holds the server's private key, so it is read into memory and piped to the fetch, never written here. A commit the
# remote does not have stops the deploy before anything is synced.
host_config=$(ssh "$RUNEJS_HOST" "cat '$RUNEJS_HOST_DIR/config/server-config.json'") \
    || { echo "Cannot read config/server-config.json on the host." >&2; exit 1; }
mkdir -p .cache/mods
fetched=$(printf '%s' "$host_config" | node dist/tools/mods-remote/cli.js fetch --config - --compile)
# The host's registries are read-only: a cache build they do not record stops it from starting. Build here as it
# will, read-only with its mods, sequence format and client minimums, and stop before anything is synced. The cache this
# makes is shipped in the image, so the host need not build it while no world runs (swap.sh).
if ! printf '%s' "$host_config" | node dist/tools/host-build-check.js --config - --keep .cache/host-build ${RUNEJS_LOCAL_SOUNDBANK:+--soundbank "$RUNEJS_LOCAL_SOUNDBANK"}; then
    echo "Refusing to deploy: commit the host's builds first (docs/MODS.md#numbering)." >&2
    exit 1
fi
unset host_config
mod_filters=()
while IFS= read -r dir; do
    [ -n "$dir" ] || continue
    relative="${dir#"$repo/.cache/mods/"}"
    mod_filters+=(--include "/${relative%%/*}/" --include "/$relative/***")
done <<< "$fetched"

ssh "$RUNEJS_HOST" "mkdir -p '$RUNEJS_HOST_DIR/app/.cache/mods' '$RUNEJS_HOST_DIR/app/.cache/build' '$RUNEJS_HOST_DIR/config'"
rsync -az --delete \
    --exclude '/deploy/host/host.env' \
    --include '/package.json' --include '/package-lock.json' \
    --include '/dist/***' --include '/cache/***' --include '/deploy/***' --include '/mods/***' --include '/mods.lock.json' \
    --include '/data/***' --exclude '/data/saves/***' \
    --exclude '*' \
    ./ "$RUNEJS_HOST:$RUNEJS_HOST_DIR/app/"
# Exactly the commits the host's config locks, and nothing older: what the image copies into .cache/mods
rsync -az --delete --delete-excluded ${mod_filters[@]+"${mod_filters[@]}"} --exclude '*' \
    .cache/mods/ "$RUNEJS_HOST:$RUNEJS_HOST_DIR/app/.cache/mods/"
rsync -az --delete .cache/host-build/ "$RUNEJS_HOST:$RUNEJS_HOST_DIR/app/.cache/build/"
# The image COPYs .cache/mods and .cache/build, and Docker leaves an empty folder out of the build context: a host that
# locks no remote mod (its config lists only local ones) would fail to build without a file in it.
ssh "$RUNEJS_HOST" "touch '$RUNEJS_HOST_DIR/app/.cache/mods/.keep' '$RUNEJS_HOST_DIR/app/.cache/build/.keep'"
rsync -az deploy/host/compose.yaml "$RUNEJS_HOST:$RUNEJS_HOST_DIR/compose.yaml"

ssh "$RUNEJS_HOST" "'$RUNEJS_HOST_DIR/app/deploy/host/swap.sh'"
echo "Deployed. Watch it start: ssh $RUNEJS_HOST \"docker compose -f $RUNEJS_HOST_DIR/compose.yaml logs -f --tail 50\""
