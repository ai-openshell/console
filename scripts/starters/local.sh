#!/usr/bin/env bash
# Checks the agent starters against the gateway `make gateway` started
# (make starters). Builds the BFF, starts it without sign-in on 127.0.0.1 and
# a port of its own (STARTERS_BFF_PORT, default 9181), runs
# scripts/starters/verify.mjs and stops the BFF again.
#
#   make starters                      every starter
#   scripts/starters/local.sh opencode one of them
#
# The stand-in model runs in Docker on the Docker host's network, on
# STAND_IN_PORT (default 11700). Needs go, node 22 and docker.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
PORT="${STARTERS_BFF_PORT:-9181}"
BIN="$ROOT/bin/starters-bff"

eval "$("$ROOT/scripts/dev-env.sh" env)"

if lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "starters: port $PORT is in use; set STARTERS_BFF_PORT" >&2
  exit 2
fi

mkdir -p "$ROOT/bin"
(cd "$ROOT/backend" && go build -o "$BIN" ./cmd/server)

log="$(mktemp)"
AUTH_DISABLED=true LISTEN_ADDRESS=127.0.0.1 PORT="$PORT" "$BIN" >"$log" 2>&1 &
bff=$!
trap 'kill "$bff" 2>/dev/null || true; rm -f "$log"' EXIT

for _ in $(seq 1 30); do
  curl -sf "http://127.0.0.1:$PORT/api/v1/readyz" >/dev/null 2>&1 && break
  sleep 1
done
if ! curl -sf "http://127.0.0.1:$PORT/api/v1/readyz" >/dev/null 2>&1; then
  echo "starters: the BFF cannot reach the gateway at $OPENSHELL_GATEWAY_URL; is make gateway running?" >&2
  cat "$log" >&2
  exit 2
fi

BFF_URL="http://127.0.0.1:$PORT" node "$ROOT/scripts/starters/verify.mjs" "$@"
