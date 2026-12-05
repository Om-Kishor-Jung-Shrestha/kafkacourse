#!/usr/bin/env bash
# Creates the HOST directory that backs local file uploads (images, lesson videos, documents, resources).
# docker-compose.yml bind-mounts it into the backend container at /opt/application/uploads.
#
#   ./scripts/setup-host-storage.sh                       # default: /opt/multihub/uploads
#   UPLOADS_HOST_PATH=/data/multihub ./scripts/setup-host-storage.sh
#
# Put the same UPLOADS_HOST_PATH in .env if you choose another location.
set -euo pipefail

DIR="${UPLOADS_HOST_PATH:-/opt/multihub/uploads}"
SUDO=""
[ -w "$(dirname "$DIR")" ] || SUDO="sudo"

echo "→ Host upload directory: $DIR"
$SUDO mkdir -p "$DIR"
# The backend container runs as root, so it can write regardless of ownership. Give the directory to the current
# user so you can browse, back up and clean it without sudo.
$SUDO chown "$(id -u):$(id -g)" "$DIR"
chmod 0755 "$DIR"
ls -ld "$DIR"

# One-time migration from the OLD named volume (only if it exists and you want to keep those files)
OLD="$(docker volume ls -q 2>/dev/null | grep -E '(^|_)backend_uploads$' | head -n1 || true)"
if [ -n "$OLD" ]; then
  echo
  echo "Found the previous Docker volume '$OLD'. To keep the files uploaded before this change, run ONCE:"
  echo "  docker run --rm -v $OLD:/from -v $DIR:/to alpine sh -c 'cp -a /from/. /to/'"
fi
echo
echo "Done. Start the stack with: docker compose up --build"
