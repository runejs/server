# Shared by the deploy scripts: where the host is, from deploy/host/host.env.
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
if [ ! -f "$here/host.env" ]; then
    echo "No $here/host.env: copy host.env.example and fill it in." >&2
    exit 1
fi
# shellcheck source=/dev/null
. "$here/host.env"
: "${RUNEJS_HOST:?set RUNEJS_HOST in host.env}" "${RUNEJS_HOST_DIR:?set RUNEJS_HOST_DIR in host.env}"
container() { ssh "$RUNEJS_HOST" "docker compose -f '$RUNEJS_HOST_DIR/compose.yaml' ps -q runejs"; }
