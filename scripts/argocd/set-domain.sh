#!/usr/bin/env bash
# ONE-TIME per environment: replaces the placeholder tokens in the manifests with your real values, then you commit and push.
#   DOMAIN_NAME   e.g. example.com                      (public apex; app.<domain>, api.<domain>, *.ops.<domain>)
#   ECR_REGISTRY  e.g. 123456789012.dkr.ecr.us-east-1.amazonaws.com   (terraform output ecr_registry)
#   JENKINS_PRIVATE_IP  terraform output jenkins_private_ip (Prometheus scrapes Jenkins metrics there)
#   GIT_REPO_URL  e.g. https://github.com/you/eksmultihub.git          (the repo Argo CD pulls from)
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${DOMAIN_NAME:?}" "${ECR_REGISTRY:?}" "${GIT_REPO_URL:?}" "${JENKINS_PRIVATE_IP:?}"
[[ "$DOMAIN_NAME" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$ ]] || { echo "DOMAIN_NAME looks wrong: $DOMAIN_NAME" >&2; exit 1; }
[[ "$JENKINS_PRIVATE_IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "JENKINS_PRIVATE_IP looks wrong" >&2; exit 1; }
[[ "$ECR_REGISTRY" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com$ ]] || { echo "ECR_REGISTRY looks wrong" >&2; exit 1; }
[[ "$GIT_REPO_URL" =~ ^(https://|git@|ssh://)[A-Za-z0-9._:/@~-]+$ ]] || { echo "GIT_REPO_URL looks wrong" >&2; exit 1; }
files=$(grep -rlE '__(DOMAIN_NAME|ECR_REGISTRY|GIT_REPO_URL|JENKINS_PRIVATE_IP)__' deploy k8s || true)
[ -n "$files" ] || { echo "No placeholder tokens left — already configured."; exit 0; }
# shellcheck disable=SC2086
sed -i -e "s|__DOMAIN_NAME__|${DOMAIN_NAME}|g" -e "s|__ECR_REGISTRY__|${ECR_REGISTRY}|g" -e "s|__GIT_REPO_URL__|${GIT_REPO_URL}|g" -e "s|__JENKINS_PRIVATE_IP__|${JENKINS_PRIVATE_IP}|g" $files
echo "Updated:"; echo "$files" | sed 's/^/  /'
echo "Now: git add -A && git commit -m 'Configure environment' && git push   (branch main), then run scripts/argocd/bootstrap.sh"
