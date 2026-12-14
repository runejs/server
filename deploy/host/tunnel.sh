#!/bin/bash
# Keeps an ssh tunnel from this Mac's RUNEJS_TUNNEL_PORT to the server's admin channel on the Docker host, which
# listens on the host's loopback only. The director and the quest seats connect to the local end. Reconnects when
# the connection drops; stop it with Ctrl-C.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/common.sh"
port="${RUNEJS_TUNNEL_PORT:-43690}"
while true; do
    ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
        -L "127.0.0.1:$port:127.0.0.1:43590" "$RUNEJS_HOST"
    echo "tunnel closed; reconnecting in 5 s" >&2
    sleep 5
done
