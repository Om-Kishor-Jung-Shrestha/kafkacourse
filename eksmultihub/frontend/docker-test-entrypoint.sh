#!/bin/sh
# Test container entrypoint. Dependencies are baked into the image (rebuilt by `docker compose build` — scripts/test.sh does that
# before every run, and Docker's layer cache makes it instant when package*.json did not change), so there is nothing to sync here.
set -e
cd /app
exec "$@"
