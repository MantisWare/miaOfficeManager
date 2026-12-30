#!/usr/bin/env bash
# Full deploy of the cloud office host to an SSD Node over SSH.
# Required env:
#   OFFICE_SSH_HOST OFFICE_SSH_USER OFFICE_SSH_KEY OFFICE_REMOTE_DIR OFFICE_HOSTNAME
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
COMPOSE_DIR="infra/compose"

need() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "deploy.sh: set $name" >&2
    exit 1
  fi
}

need OFFICE_SSH_HOST
need OFFICE_SSH_USER
need OFFICE_SSH_KEY
need OFFICE_REMOTE_DIR
need OFFICE_HOSTNAME

if [[ ! -f "$OFFICE_SSH_KEY" ]]; then
  echo "deploy.sh: OFFICE_SSH_KEY not found: $OFFICE_SSH_KEY" >&2
  exit 1
fi

SSH=(ssh -i "$OFFICE_SSH_KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new)
RSYNC_SSH="ssh -i $OFFICE_SSH_KEY -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
REMOTE="${OFFICE_SSH_USER}@${OFFICE_SSH_HOST}"

echo "==> Checking SSH login to $REMOTE"
"${SSH[@]}" "$REMOTE" "echo ok && mkdir -p '$OFFICE_REMOTE_DIR'"

echo "==> Rsync source to $OFFICE_REMOTE_DIR"
rsync -az --delete \
  --exclude node_modules \
  --exclude out \
  --exclude .git \
  --exclude '**/offices/**' \
  --exclude '.env' \
  --exclude 'infra/compose/.env' \
  -e "$RSYNC_SSH" \
  "$ROOT/" "$REMOTE:$OFFICE_REMOTE_DIR/"

echo "==> Remote .env"
# Capture exit status under set -e (first deploy exits 2 after copying .env.example).
env_status=0
"${SSH[@]}" "$REMOTE" bash -s <<EOF || env_status=$?
set -euo pipefail
cd '$OFFICE_REMOTE_DIR/$COMPOSE_DIR'
if [[ ! -f .env ]]; then
  if [[ -f .env.example ]]; then
    cp .env.example .env
    echo "Created .env from .env.example. Set POSTGRES_PASSWORD and ENCRYPTION_KEY, then re-run deploy.sh."
    exit 2
  fi
  echo "Missing .env and .env.example" >&2
  exit 1
fi
# Keep existing secrets; only ensure hostname hint is present.
if ! grep -q '^OFFICE_PUBLIC_ORIGIN=' .env 2>/dev/null; then
  echo "OFFICE_PUBLIC_ORIGIN=https://$OFFICE_HOSTNAME" >> .env
fi
EOF
if [[ $env_status -eq 2 ]]; then
  exit 0
fi
if [[ $env_status -ne 0 ]]; then
  exit $env_status
fi

echo "==> docker compose up -d --build"
"${SSH[@]}" "$REMOTE" bash -s <<EOF
set -euo pipefail
cd '$OFFICE_REMOTE_DIR/$COMPOSE_DIR'
export OFFICE_HOSTNAME='$OFFICE_HOSTNAME'
docker compose --env-file .env -f docker-compose.yml up -d --build
echo "==> Waiting for health"
for i in \$(seq 1 60); do
  if docker compose --env-file .env exec -T api node -e "fetch('http://127.0.0.1:3100/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
    echo "API healthy"
    echo "Public URL: https://$OFFICE_HOSTNAME"
    exit 0
  fi
  sleep 2
done
echo "API did not become healthy in time" >&2
docker compose --env-file .env ps >&2
exit 1
EOF

echo "Deploy finished."
