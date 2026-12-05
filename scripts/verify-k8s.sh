#!/usr/bin/env bash
# Offline validation of every Kubernetes overlay: kustomize build -> kubeconform (strict, built-in API kinds; CRDs such as Kong/Argo are
# skipped because their schemas are not bundled) -> repository policy checks (no committed secrets, images pinned, probes, limits).
# Needs: kustomize, kubeconform (set KUSTOMIZE / KUBECONFORM / SCHEMA_DIR to override), python3 + PyYAML.
set -euo pipefail
cd "$(dirname "$0")/.."
KUSTOMIZE=${KUSTOMIZE:-kustomize}; KUBECONFORM=${KUBECONFORM:-kubeconform}
fail=0
for dir in deploy/platform deploy/dev deploy/observability; do
  [ -f "$dir/kustomization.yaml" ] || { echo "skip $dir (no kustomization)"; continue; }
  out=$(mktemp)
  echo "== $dir"
  "$KUSTOMIZE" build "$dir" > "$out" || { echo "FAIL kustomize build $dir"; fail=1; continue; }
  if [ -n "${SCHEMA_DIR:-}" ]; then
    "$KUBECONFORM" -strict -ignore-missing-schemas -schema-location "$SCHEMA_DIR/{{.ResourceKind}}{{.StrictSuffix}}.json" -schema-location "$SCHEMA_DIR/{{.ResourceKind}}.json" -summary - < "$out" || fail=1
  else
    "$KUBECONFORM" -strict -ignore-missing-schemas -summary - < "$out" || fail=1
  fi
  python3 scripts/ci/k8s-policy-check.py "$out" || fail=1
done
# dashboards copied into k8s/observability must equal the compose originals
for f in infra/grafana/dashboards/*.json; do
  cmp -s "$f" "k8s/observability/base/config/dashboards/$(basename "$f")" || { echo "FAIL dashboard drift: $f (copy it into k8s/observability/base/config/dashboards/)"; fail=1; }
done
[ "$fail" = 0 ] && echo "verify-k8s: OK" || { echo "verify-k8s: FAILED"; exit 1; }
