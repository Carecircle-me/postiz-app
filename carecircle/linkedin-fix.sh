#!/bin/sh
# Fail-loud LinkedIn patch for the compiled providers under /app.
# Same effect as the previous startup patch: personal scopes and username
# fallback, no prompt=none, safe /v2/me, separate Page credentials, Page
# scopes without openid/profile, and /v2/me instead of /v2/userinfo.
# Unlike the old script, a missing pattern stops the process.
set -eu

ROOT="${1:-/app}"
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PATCHER="$SCRIPT_DIR/patch-linkedin.js"
if [ ! -f "$PATCHER" ]; then
  PATCHER="/tmp/patch-linkedin.js"
fi
if [ ! -f "$PATCHER" ]; then
  echo "[linkedin-fix] ERROR: patch-linkedin.js not found" >&2
  exit 1
fi

node "$PATCHER" "$ROOT"

if [ "$#" -gt 0 ]; then
  shift
fi
if [ "$#" -gt 0 ]; then
  exec docker-entrypoint.sh "$@"
fi
