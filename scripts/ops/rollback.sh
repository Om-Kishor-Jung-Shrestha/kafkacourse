#!/usr/bin/env bash
# MANUAL rollback of the dev environment to the previous release (same mechanism as the pipeline's automatic rollback).
#   GIT_REPO_URL, GIT_USERNAME, GIT_TOKEN in the environment; kubectl configured. Optional: REASON="why".
# Flow: git revert on gitops/dev -> Argo CD (polls Git ~3 min; or click Refresh in the Argo CD UI) -> Deployments return to the old digests.
set -euo pipefail
cd "$(dirname "$0")/../.."
export ROLLBACK_EXPECTED_FILE=$(mktemp)
REASON="${REASON:-manual rollback by ${USER:-operator}}" scripts/ci/gitops-rollback.sh
set -a; . "$ROLLBACK_EXPECTED_FILE"; set +a
echo "Waiting for the Deployments to run the previous images…"
for i in $(seq 1 80); do
  b=$(kubectl -n multihub-dev get deploy backend -o jsonpath='{.spec.template.spec.containers[?(@.name=="backend")].image}')
  f=$(kubectl -n multihub-dev get deploy frontend -o jsonpath='{.spec.template.spec.containers[?(@.name=="frontend")].image}')
  [ "$b" = "$BACKEND_IMAGE" ] && [ "$f" = "$FRONTEND_IMAGE" ] && break; sleep 15
done
kubectl -n multihub-dev rollout status deploy/backend --timeout=300s
kubectl -n multihub-dev rollout status deploy/frontend --timeout=300s
echo "Rolled back."
