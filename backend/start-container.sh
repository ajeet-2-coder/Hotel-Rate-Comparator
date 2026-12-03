#!/bin/bash
set -euo pipefail

pids=()
temporal_log=$(mktemp)
stop_children() {
  if (( ${#pids[@]} )); then
    kill -TERM "${pids[@]}" 2>/dev/null || true
    wait "${pids[@]}" 2>/dev/null || true
  fi
  rm -f "$temporal_log"
}
trap stop_children EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

export TEMPORAL_ADDRESS=127.0.0.1:7233
export WORKFLOW_BUNDLE_PATH="$PWD/backend/dist/src/workflow-bundle.js"

GOMEMLIMIT=160MiB GOMAXPROCS=1 temporal server start-dev \
  --headless --ip 127.0.0.1 --port 7233 --db-filename "${TMPDIR:-/tmp}/hotel-temporal.db" \
  > >(tee "$temporal_log") 2>&1 &
temporal_pid=$!
pids+=("$temporal_pid")

for ((attempt = 1; ; attempt++)); do
  # The gRPC port can respond before Temporal's internal services finish starting.
  if grep -q '^Temporal Server:' "$temporal_log"; then
    break
  fi
  if (( attempt >= 90 )) || ! kill -0 "$temporal_pid" 2>/dev/null; then
    echo 'Temporal did not become ready.' >&2
    exit 1
  fi
  sleep 1
done

node --max-old-space-size=96 --max-semi-space-size=4 backend/dist/src/worker.js &
pids+=("$!")
node --max-old-space-size=64 --max-semi-space-size=4 backend/dist/src/server.js &
pids+=("$!")

status=0
wait -n "${pids[@]}" || status=$?
echo "A service exited (status $status). Stopping the container." >&2
exit 1
