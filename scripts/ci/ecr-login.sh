#!/usr/bin/env bash
# Logs the local Docker daemon in to the private Amazon ECR registry using the EC2 INSTANCE ROLE (AWS CLI credential chain).
# No static AWS keys are used or accepted. The password goes from `aws` to `docker login` through a pipe — never an argument or a file.
#   AWS_REGION, ECR_REGISTRY   required (non-secret)
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_env AWS_REGION ECR_REGISTRY
require_cmd aws docker
forbid_static_aws_keys
[[ "$ECR_REGISTRY" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com$ ]] || die "ECR_REGISTRY must look like <account>.dkr.ecr.<region>.amazonaws.com"
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
log "logged in to ${ECR_REGISTRY} (instance role)"
