#!/bin/bash
# Runs on the Docker host, called by deploy.sh from the synced code: builds the image, sees to it that the image carries the
# client cache this host's settings make, and only then replaces the running container. The world runs until that last step.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
test -f config/server-config.json || { echo 'no config/server-config.json on the host' >&2; exit 1; }
built=app/.cache/build
canon=runejs_quests
# The running server's image under a name of its own: the build takes runejs:local from it, and an image without a name may be
# gone. It gets runejs:local back when the new one is no good, so the next deploy and a rollback still know it.
running=
if docker image inspect runejs:local >/dev/null 2>&1; then
    docker tag runejs:local runejs:running
    running=1
fi
undo() {
    trap - ERR
    if [ -n "$running" ]; then
        docker tag runejs:running runejs:local
        docker rmi runejs:running >/dev/null
    fi
    echo "Not deployed: the running server was left as it is." >&2
}
trap undo ERR

docker compose build
# The shipped cache is checked as the container's start will check it, with this host's config, soundbank and live numbers, and
# built here when anything differs: a minute that would otherwise pass without a world. The canon is a copy, since a build may
# note a live number beside it and the running server owns it. A first deploy has no canon yet; its container builds for itself.
if docker volume inspect "$canon" >/dev/null 2>&1; then
    before=$(cksum "$built/built.json" 2>/dev/null || true)
    docker run --rm --label wud.watch=false --network none --memory 3g --cpu-shares 128 --user "$(id -u):$(id -g)" \
        -v "$PWD/config:/usr/src/app/config:ro" \
        -v "$canon:/usr/src/app/data/quests/dynamic:ro" \
        -v "$PWD/$built:/usr/src/app/.cache/build" \
        runejs:local bash -c 'cp -R data/quests/dynamic /tmp/canon && RUNEJS_DYNAMIC_QUESTS=/tmp/canon exec node --max-old-space-size=2048 dist/tools/cache-build.js'
    if [ "$before" = "$(cksum "$built/built.json")" ]; then
        echo "The shipped client cache is this host's: the container will use it."
    else
        echo "The shipped client cache was not this host's: built it here, before the running server stops."
        docker compose build
    fi
fi

trap - ERR
if [ -n "$running" ]; then
    docker tag runejs:running runejs:prev
    docker rmi runejs:running >/dev/null
fi
docker compose up -d --no-build
docker image prune -f >/dev/null
