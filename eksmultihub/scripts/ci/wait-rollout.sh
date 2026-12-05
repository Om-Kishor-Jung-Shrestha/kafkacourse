#!/usr/bin/env bash
# After the digests were pushed to gitops/dev, Argo CD (polling Git, ~3 min) applies them. This waits until the Deployments run EXACTLY
# the new digests and are rolled out. Reads build/image-digests.env. ROLLOUT_WAIT_SECONDS (default 1200).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$(repo_root)"
require_cmd kubectl
set -a; . build/image-digests.env; set +a
deadline=$(( $(date +%s) + ${ROLLOUT_WAIT_SECONDS:-1200} ))
current() { kubectl -n multihub-dev get deploy "$1" -o jsonpath='{.spec.template.spec.containers[?(@.name=="'"$1"'")].image}' 2>/dev/null || true; }
until [ "$(current backend)" = "$BACKEND_IMAGE" ] && [ "$(current frontend)" = "$FRONTEND_IMAGE" ]; do
  [ "$(date +%s)" -lt "$deadline" ] || die "Argo CD has not applied the new images in time. Check: kubectl -n argocd get applications  (agent has read-only access there)"
  log "waiting for Argo CD to apply the new digests…"; sleep 15
done
remaining=$(( deadline - $(date +%s) )); [ "$remaining" -gt 60 ] || remaining=60
kubectl -n multihub-dev rollout status deploy/backend --timeout="${remaining}s"
kubectl -n multihub-dev rollout status deploy/frontend --timeout="${remaining}s"
log "rollout complete"
