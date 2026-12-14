#!/bin/bash
# Runs the login, update and game servers together. When any of them stops, the others are stopped and the
# container exits, so Docker's restart policy brings all three back together.
set -u
node --max-old-space-size=512 dist/server/runner.js -login &
node --max-old-space-size=512 dist/server/runner.js -update &
node --max-old-space-size=2048 dist/server/runner.js -game &
trap 'kill $(jobs -p) 2>/dev/null; wait' TERM INT
wait -n
status=$?
kill $(jobs -p) 2>/dev/null
wait
exit $status
