#!/usr/bin/env bash
# Build ONCE per commit, scan, push to ECR, and record immutable digests.
#
#   scripts/ci/build-push.sh build     build the three images locally + Trivy image scan (no registry access needed for the build)
#   scripts/ci/build-push.sh push      ECR login, push, read the digests back from ECR, write build/image-digests.env
#
# Images (tag = FULL commit SHA, never `latest`):
#   $ECR_REGISTRY/$ECR_BACKEND_REPO:<sha>            backend runtime image
#   $ECR_REGISTRY/$ECR_BACKEND_REPO:<sha>-migrate    backend `migrate` target (prisma db push Job; prisma CLI is a devDependency)
#   $ECR_REGISTRY/$ECR_FRONTEND_REPO:<sha>           frontend (NEXT_PUBLIC_API_URL=https://api.$DOMAIN_NAME — a PUBLIC value, never a secret)
# ECR tags are immutable: when a tag already exists (re-run of the same commit) it is NOT pushed again, its digest is reused.
# Required env: GIT_COMMIT (40-hex), DOMAIN_NAME, ECR_REGISTRY, ECR_BACKEND_REPO, ECR_FRONTEND_REPO; push also: AWS_REGION.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$(repo_root)"

mode="${1:-}"
[ "$mode" = "build" ] || [ "$mode" = "push" ] || die "usage: build-push.sh build|push"
require_env GIT_COMMIT DOMAIN_NAME ECR_REGISTRY ECR_BACKEND_REPO ECR_FRONTEND_REPO
require_cmd docker
[[ "$GIT_COMMIT" =~ ^[0-9a-f]{40}$ ]] || die "GIT_COMMIT must be the full 40-character commit SHA"
[[ "$DOMAIN_NAME" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || die "DOMAIN_NAME is not a valid host name"

BACKEND_REF="${ECR_REGISTRY}/${ECR_BACKEND_REPO}:${GIT_COMMIT}"
MIGRATE_REF="${ECR_REGISTRY}/${ECR_BACKEND_REPO}:${GIT_COMMIT}-migrate"
FRONTEND_REF="${ECR_REGISTRY}/${ECR_FRONTEND_REPO}:${GIT_COMMIT}"
export DOCKER_BUILDKIT=1

build_images() {
  grep -Eq '^FROM .* AS migrate[[:space:]]*$' backend/Dockerfile \
    || die "backend/Dockerfile has no 'migrate' build stage (FROM ... AS migrate). It is added by the Kubernetes layer; the pipeline needs it."
  log "building backend runtime image"
  docker build --pull -f backend/Dockerfile -t "$BACKEND_REF" ./backend
  log "building backend migrate image"
  docker build -f backend/Dockerfile --target migrate -t "$MIGRATE_REF" ./backend
  log "building frontend image (NEXT_PUBLIC_API_URL=https://api.${DOMAIN_NAME})"
  docker build -f frontend/Dockerfile --build-arg "NEXT_PUBLIC_API_URL=https://api.${DOMAIN_NAME}" --build-arg "API_GATEWAY_URL=http://backend.multihub-dev.svc.cluster.local:3001" -t "$FRONTEND_REF" ./frontend
  local ref
  for ref in "$BACKEND_REF" "$MIGRATE_REF" "$FRONTEND_REF"; do
    "$(dirname "${BASH_SOURCE[0]}")/trivy-scan.sh" image "$ref"
  done
}

ecr_digest() { # ecr_digest <repo> <tag>  → prints sha256:… or nothing when the tag does not exist
  aws ecr describe-images --region "$AWS_REGION" --repository-name "$1" --image-ids "imageTag=$2" \
    --query 'imageDetails[0].imageDigest' --output text 2>/dev/null | grep -E '^sha256:[0-9a-f]{64}$' || true
}

push_one() { # push_one <local-ref> <repo> <tag>  → prints repo@sha256:…
  local ref="$1" repo="$2" tag="$3" digest
  digest="$(ecr_digest "$repo" "$tag")"
  if [ -n "$digest" ]; then
    log "tag ${repo}:${tag} already exists in ECR (immutable) — reusing its digest" >&2
  else
    docker push "$ref" >&2
    digest="$(ecr_digest "$repo" "$tag")"
    [ -n "$digest" ] || die "could not read the digest of ${repo}:${tag} back from ECR after the push"
  fi
  printf '%s/%s@%s\n' "$ECR_REGISTRY" "$repo" "$digest"
}

push_images() {
  require_env AWS_REGION
  require_cmd aws
  "$(dirname "${BASH_SOURCE[0]}")/ecr-login.sh"
  local backend migrate frontend
  backend="$(push_one "$BACKEND_REF" "$ECR_BACKEND_REPO" "$GIT_COMMIT")"
  migrate="$(push_one "$MIGRATE_REF" "$ECR_BACKEND_REPO" "${GIT_COMMIT}-migrate")"
  frontend="$(push_one "$FRONTEND_REF" "$ECR_FRONTEND_REPO" "$GIT_COMMIT")"
  mkdir -p build
  umask 077
  { printf 'BACKEND_IMAGE=%s\n' "$backend"; printf 'MIGRATE_IMAGE=%s\n' "$migrate"; printf 'FRONTEND_IMAGE=%s\n' "$frontend"; printf 'GIT_COMMIT=%s\n' "$GIT_COMMIT"; } > build/image-digests.env
  log "wrote build/image-digests.env (deploy by digest, not by tag)"
  cat build/image-digests.env
}

case "$mode" in
  build) build_images ;;
  push)  push_images ;;
esac
