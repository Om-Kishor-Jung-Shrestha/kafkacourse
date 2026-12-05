#!/usr/bin/env bash
# Apply your secrets: mirror them to multihub.env (readable even by snap-packaged Docker), recreate the backend, verify.
#
#   cp .env.example .env      # once
#   nano .env                 # fill in AWS_* / CLOUDINARY_* (and anything else you want)
#   ./scripts/setup-env.sh    # no argument = use ./.env      (or pass any other file: ./scripts/setup-env.sh /path/to/file)
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:-}"
if [ -z "$SRC" ]; then
  if [ -f .env ]; then SRC=.env; else echo "✖ ./.env not found. First:  cp .env.example .env   and fill it in."; exit 1; fi
fi
[ -f "$SRC" ] || { echo "✖ file not found: $SRC"; exit 1; }

# Clean copy: no Windows line endings, no trailing spaces. Everything else is untouched.
CLEAN="$(mktemp)"; sed -e 's/\r$//' -e 's/[[:space:]]*$//' "$SRC" > "$CLEAN"
for f in multihub.env .env; do
  if [ -f "$f" ] && ! cmp -s "$f" "$CLEAN" && [ "$f" != "$SRC" ]; then cp "$f" "$f.bak.$(date +%s)"; echo "• existing $f backed up"; fi
done
cp "$CLEAN" multihub.env; cp "$CLEAN" .env; rm -f "$CLEAN"; chmod 600 multihub.env .env
echo "✔ secrets applied ($(grep -cE '^[A-Za-z0-9_]+=.+' multihub.env) non-empty assignments) → .env and multihub.env"

echo "• recreating the backend so it re-reads them …"
docker compose up -d --force-recreate backend
for i in $(seq 1 40); do [ "$(docker compose ps --format '{{.Health}}' backend 2>/dev/null)" = healthy ] && break; sleep 3; done
./scripts/check-env.sh
