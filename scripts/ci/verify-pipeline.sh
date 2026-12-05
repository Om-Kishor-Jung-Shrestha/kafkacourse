#!/usr/bin/env bash
# Fast sanity checks of the pipeline's own prerequisites (agent tools, no static AWS keys, Sonar main-only policy still in the code).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$(repo_root)"
require_cmd docker git python3 aws trivy kubectl kustomize kubeconform sonar-scanner
forbid_static_aws_keys
docker info >/dev/null 2>&1 || die "docker daemon is not reachable by this user"
grep -q "Branch.isMain" groovylib/vars/multihubPipeline.groovy || die "Sonar/deploy main-only guard missing from the pipeline"
grep -q 'BRANCH_NAME" != "main"' scripts/ci/sonar-scan.sh || die "Sonar script lost its main-only guard"
for f in scripts/ci/*.sh scripts/k8s/*.sh scripts/gitops/*.sh scripts/argocd/*.sh; do bash -n "$f" || die "syntax error in $f"; done
log "pipeline prerequisites OK"
