#!/bin/sh
# Frontend DEV container entrypoint. Dependencies are baked into the image, so there is nothing to install here; the only thing
# worth guarding is the Next.js build cache (.next, a named volume that survives rebuilds): a cache written by another Next version
# is the classic cause of an instant `GET / 500`, and is cheap to rebuild.
set -e
cd /app
NEXT_VERSION="$(node -p "require('next/package.json').version")"
mkdir -p .next
if [ "$(cat .next/.multihub-next-version 2>/dev/null)" != "$NEXT_VERSION" ]; then
  echo "[frontend] Next.js $NEXT_VERSION (cache was for something else) — clearing .next cache"
  find .next -mindepth 1 -delete 2>/dev/null || true
  echo "$NEXT_VERSION" > .next/.multihub-next-version
fi
exec "$@"
