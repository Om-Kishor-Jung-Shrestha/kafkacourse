#!/usr/bin/env bash
# One-time (idempotent) creation of the in-cluster secrets that are generated, not fetched: database / cache / Grafana / operator-UI
# passwords. Existing secrets are NEVER overwritten (re-running is safe). Nothing is written to disk or printed; read credentials back with
# scripts/k8s/show-ops-credentials.sh. Requires: kubectl pointed at the cluster, openssl. Run after the platform namespaces exist
# (Argo CD app `multihub-platform` creates them; `scripts/argocd/bootstrap.sh` calls this at the right moment).
set -euo pipefail
command -v kubectl >/dev/null || { echo "kubectl not found" >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl not found" >&2; exit 1; }

rand() { openssl rand -hex 24; }
exists() { kubectl -n "$1" get secret "$2" >/dev/null 2>&1; }

# create_secret NAMESPACE NAME key=value...   (values via stdin-free --from-literal: kubectl never echoes them)
create_secret() {
  local ns=$1 name=$2; shift 2
  if exists "$ns" "$name"; then echo "  = $ns/$name already exists (kept)"; return; fi
  kubectl -n "$ns" create secret generic "$name" "$@" >/dev/null
  echo "  + $ns/$name created"
}
get() { kubectl -n "$1" get secret "$2" -o "jsonpath={.data.$3}" | base64 -d; }

for ns in data monitoring multihub-dev; do
  kubectl get namespace "$ns" >/dev/null 2>&1 || { echo "namespace $ns does not exist yet — sync the multihub-platform Argo CD application first" >&2; exit 1; }
done

echo "Database and cache:"
create_secret data postgres-auth --from-literal=POSTGRES_USER=multihub --from-literal=POSTGRES_PASSWORD="$(rand)" --from-literal=POSTGRES_DB=multihub_dev
create_secret data redis-auth --from-literal=password="$(rand)"

echo "Copies for the namespaces that need them (same values):"
create_secret monitoring postgres-auth --from-literal=POSTGRES_USER="$(get data postgres-auth POSTGRES_USER)" --from-literal=POSTGRES_PASSWORD="$(get data postgres-auth POSTGRES_PASSWORD)" --from-literal=POSTGRES_DB="$(get data postgres-auth POSTGRES_DB)"
create_secret monitoring redis-auth --from-literal=password="$(get data redis-auth password)"
create_secret multihub-dev postgres-auth --from-literal=POSTGRES_USER="$(get data postgres-auth POSTGRES_USER)" --from-literal=POSTGRES_PASSWORD="$(get data postgres-auth POSTGRES_PASSWORD)" --from-literal=POSTGRES_DB="$(get data postgres-auth POSTGRES_DB)"
create_secret multihub-dev redis-auth --from-literal=password="$(get data redis-auth password)"

echo "Operator UIs:"
create_secret monitoring grafana-admin --from-literal=admin-user=admin --from-literal=admin-password="$(rand)"
if ! exists monitoring ops-basic-auth; then
  kubectl -n monitoring create secret generic ops-basic-auth --from-literal=username=ops-admin --from-literal=password="$(rand)" >/dev/null
  kubectl -n monitoring label secret ops-basic-auth konghq.com/credential=basic-auth >/dev/null
  echo "  + monitoring/ops-basic-auth created"
else
  echo "  = monitoring/ops-basic-auth already exists (kept)"
fi
echo "Alertmanager:"
if ! exists monitoring alertmanager-config; then
  # no-op config so the pod starts; scripts/k8s/configure-alerting.sh installs the real e-mail configuration
  kubectl -n monitoring create secret generic alertmanager-config --from-literal=alertmanager.yml=$'route:\n  receiver: "null"\nreceivers:\n  - name: "null"\n' >/dev/null
  echo "  + monitoring/alertmanager-config created (placeholder: run scripts/k8s/configure-alerting.sh)"
else
  echo "  = monitoring/alertmanager-config already exists (kept)"
fi
echo "Done. Show the generated logins with: scripts/k8s/show-ops-credentials.sh"
