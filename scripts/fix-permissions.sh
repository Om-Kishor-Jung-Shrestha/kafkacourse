#!/usr/bin/env bash
# ONLY needed once, to clean up leftovers of OLDER versions of this stack, whose containers ran as root and left root-owned
# folders (node_modules, dist, .next, package-lock.json) in your checkout — the cause of `npm error EACCES`.
# Current containers run as a non-root user and never write into your checkout, so you should not need this again.
set -euo pipefail
cd "$(dirname "$0")/.."

if command -v docker >/dev/null 2>&1 && docker compose ps -q 2>/dev/null | grep -q .; then
  echo "Stopping the compose stack so nothing is writing into the folders while ownership changes…"
  docker compose down
fi

echo "Taking ownership of $(pwd) for $(id -un) (sudo password may be requested)…"
sudo chown -R "$(id -u):$(id -g)" .
rm -rf backend/dist frontend/.next backend/tsconfig.tsbuildinfo frontend/tsconfig.tsbuildinfo

echo
echo "Done. Now run:"
echo "  (cd backend  && npm install && npm run lint && npm run typecheck && npm test)"
echo "  (cd frontend && npm install && npm run lint && npm run typecheck && npm test)"
echo
echo "Optional: remove volumes left over from older versions (they hold no data you need):"
echo "  docker volume rm multihub_backend_node_modules multihub_frontend_node_modules multihub_backend_dist multihub_frontend_next 2>/dev/null || true"
