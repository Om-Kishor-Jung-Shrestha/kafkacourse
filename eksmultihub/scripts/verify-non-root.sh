#!/usr/bin/env bash
# Builds the PRODUCTION images and fails if either would run as root (UID 0). Needs a Docker daemon; no secrets are used.
#   scripts/verify-non-root.sh
set -euo pipefail
cd "$(dirname "$0")/.."
fail=0
for svc in backend frontend; do
  img="multihub-${svc}:nonroot-check"
  docker build -q -t "$img" "./${svc}" >/dev/null
  configured="$(docker image inspect -f '{{.Config.User}}' "$img")"
  effective="$(docker run --rm --entrypoint id "$img" -u)"
  echo "${svc}: Config.User='${configured}' effective uid=${effective}"
  if [ -z "$configured" ] || [ "$effective" = "0" ]; then echo "FAIL: ${svc} runs as root" >&2; fail=1; fi
  # the runtime user must be able to write where it needs to (uploads for the API, the Next cache for the web)
  if [ "$svc" = backend ]; then docker run --rm --entrypoint sh "$img" -c 'touch /opt/application/uploads/.w && rm /opt/application/uploads/.w' || { echo "FAIL: backend uploads dir not writable" >&2; fail=1; }; fi
done
exit $fail
