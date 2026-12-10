#!/usr/bin/env bash
# Build (and optionally publish) MiaOfficeManager for macOS from a blank checkout.
# Usage: ./publish-mac.sh [--publish] [--allow-unsigned] [--no-bump]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "publish-mac.sh must run on macOS." >&2
  exit 1
fi

die() { echo "$*" >&2; exit 1; }

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Missing '$1'. $2"
}

# --- bootstrap ---
need_cmd git "Install Xcode Command Line Tools: xcode-select --install"
if ! xcode-select -p >/dev/null 2>&1; then
  die "Xcode Command Line Tools required: xcode-select --install"
fi

if ! command -v node >/dev/null 2>&1; then
  die "Node.js 20+ required. Install from https://nodejs.org/ and re-run."
fi
NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [[ "$NODE_MAJOR" -lt 20 ]]; then
  die "Node.js 20+ required (found $(node -v))."
fi

if ! command -v corepack >/dev/null 2>&1; then
  die "corepack is required to activate pnpm (comes with Node 20+)."
fi
corepack enable >/dev/null 2>&1 || true
corepack prepare pnpm@11.5.2 --activate

if ! command -v python3 >/dev/null 2>&1; then
  die "Python 3.11+ required for node-gyp. Install Python and re-run."
fi
python3 -m pip install --user --upgrade setuptools >/dev/null

if [[ -f "$ROOT/.env.signing" ]]; then
  # shellcheck disable=SC1091
  set -a
  # Prefer sourcing without exporting secrets to child logs beyond env.
  source "$ROOT/.env.signing"
  set +a
  echo "Loaded .env.signing"
fi

echo "Installing dependencies…"
pnpm install --frozen-lockfile

PUBLISH_ARGS=()
for arg in "$@"; do
  case "$arg" in
    --publish|--allow-unsigned|--no-bump) PUBLISH_ARGS+=("$arg") ;;
    -h|--help)
      echo "Usage: ./publish-mac.sh [--publish] [--allow-unsigned] [--no-bump]"
      echo "  First platform to publish bumps minor. Second platform: --publish --no-bump"
      exit 0
      ;;
    *)
      die "Unknown argument: $arg"
      ;;
  esac
done

if [[ " ${PUBLISH_ARGS[*]} " == *" --publish "* ]]; then
  need_cmd gh "Install GitHub CLI: https://cli.github.com/"
fi

exec node "$ROOT/tools/local-release.cjs" mac "${PUBLISH_ARGS[@]}"
