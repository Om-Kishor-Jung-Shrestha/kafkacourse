#!/usr/bin/env bash
# kubectl access for the CI agent through its EC2 instance role (EKS access entry: edit in multihub-dev/multihub-test, view elsewhere).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_env AWS_REGION CLUSTER_NAME
require_cmd aws kubectl
forbid_static_aws_keys
aws eks update-kubeconfig --region "$AWS_REGION" --name "$CLUSTER_NAME" >/dev/null
kubectl -n multihub-dev get deployments >/dev/null || die "kubectl cannot reach the cluster / namespace multihub-dev"
log "kubectl ready for cluster $CLUSTER_NAME"
