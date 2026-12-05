#!/usr/bin/env bash
# Hands the cluster to Argo CD (GitOps). Run once, after Terraform created the cluster + installed Argo CD, and after
# scripts/argocd/set-domain.sh values were committed and pushed. Requires kubectl (kubeconfig from `terraform output kubeconfig_command`).
#   1. AppProject + platform Application  -> Argo CD creates the namespaces, Postgres, Redis, Kafka
#   2. bootstrap-secrets.sh               -> generated passwords (pods wait for them)
#   3. observability + dev Applications   -> Prometheus/Loki/Alloy/Tempo/Grafana/Kafka UI/RedisInsight … and the MultiHub app
# The dev Application tracks branch gitops/dev, which Jenkins creates on the first deploy (until then it shows "Unknown": expected).
set -euo pipefail
cd "$(dirname "$0")/../.."
grep -rq '__GIT_REPO_URL__' deploy/argocd && { echo "Placeholders still present: run scripts/argocd/set-domain.sh, commit and push first." >&2; exit 1; }
kubectl get namespace argocd >/dev/null || { echo "namespace argocd not found — did Terraform (infra/02-eks) finish?" >&2; exit 1; }
kubectl apply -f deploy/argocd/project.yaml
kubectl apply -f deploy/argocd/argocd-ops.yaml
kubectl apply -f deploy/argocd/app-platform.yaml
echo "Waiting for the platform namespaces (Argo CD sync)…"
for i in $(seq 1 60); do
  kubectl get ns data monitoring multihub-dev >/dev/null 2>&1 && break
  sleep 5; [ "$i" = 60 ] && { echo "namespaces did not appear in 5 min — check: kubectl -n argocd get applications" >&2; exit 1; }
done
scripts/k8s/bootstrap-secrets.sh
kubectl apply -f deploy/argocd/app-observability.yaml
kubectl apply -f deploy/argocd/app-dev.yaml
echo "Applications created:"; kubectl -n argocd get applications
echo "Next: AWS secret -> cluster:  AWS_REGION=<region> scripts/k8s/sync-secrets.sh ;  UIs: scripts/k8s/show-ops-credentials.sh"
