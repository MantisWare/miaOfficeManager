#!/usr/bin/env bash
set -euo pipefail

echo "[office-host] harness check:"
for b in codex hermes gemini opencode; do
  if command -v "$b" >/dev/null 2>&1; then
    echo "  $b: $(command -v "$b")"
  else
    echo "  $b: MISSING"
  fi
done

if [[ ! -d /data ]]; then
  mkdir -p /data/offices
fi

# Prefer compiled JS; fall back to tsx when present.
if [[ -f /app/out/server/server/index.js ]]; then
  exec node /app/out/server/server/index.js
fi
if [[ -f /app/out/server/index.js ]]; then
  exec node /app/out/server/index.js
fi
exec pnpm exec tsx /app/src/server/index.ts
