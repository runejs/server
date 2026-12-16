#!/bin/bash
# Deploys this checkout to the Docker host: builds dist here, syncs the code, keeps the running image as
# runejs:prev for a rollback, and rebuilds and restarts the container. Saves, quest canon and staging are volumes
# and survive; the host's config is never touched. Roll back with:
#   ssh $RUNEJS_HOST "docker tag runejs:prev runejs:local && docker compose -f $RUNEJS_HOST_DIR/compose.yaml up -d --no-build"
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

cd "$repo"
npm run -s build

ssh "$RUNEJS_HOST" "mkdir -p '$RUNEJS_HOST_DIR/app' '$RUNEJS_HOST_DIR/config'"
rsync -az --delete \
    --exclude '/deploy/host/host.env' \
    --include '/package.json' --include '/package-lock.json' \
    --include '/dist/***' --include '/cache/***' --include '/deploy/***' --include '/mods/***' \
    --include '/data/***' --exclude '/data/saves/***' \
    --exclude '*' \
    ./ "$RUNEJS_HOST:$RUNEJS_HOST_DIR/app/"
rsync -az deploy/host/compose.yaml "$RUNEJS_HOST:$RUNEJS_HOST_DIR/compose.yaml"

ssh "$RUNEJS_HOST" "set -e
    cd '$RUNEJS_HOST_DIR'
    test -f config/server-config.json || { echo 'no config/server-config.json on the host'; exit 1; }
    docker image inspect runejs:local >/dev/null 2>&1 && docker tag runejs:local runejs:prev || true
    docker compose up -d --build
    docker image prune -f >/dev/null"
echo "Deployed. Watch it start: ssh $RUNEJS_HOST \"docker compose -f $RUNEJS_HOST_DIR/compose.yaml logs -f --tail 50\""
