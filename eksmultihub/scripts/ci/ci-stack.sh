#!/usr/bin/env bash
# Isolated CI application stack helpers. They only touch compose projects whose name starts with "multihub-ci" — never a developer's
# project (`multihub`) or its volumes.
#   scripts/ci/ci-stack.sh down      docker compose down --volumes --remove-orphans for THIS build's project
#   scripts/ci/ci-stack.sh reap      same for projects left behind by earlier aborted builds (names multihub-ci-*)
#   scripts/ci/ci-stack.sh uploads   empty the CI uploads folder (it is written by a container as another uid, so a container removes it)
#   scripts/ci/ci-stack.sh prune     remove dangling images / old build cache left by this build (never tagged images of other projects)
# Project name: COMPOSE_PROJECT_NAME, else CI_COMPOSE_PROJECT (set per build by the Jenkinsfile), else multihub-ci.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$(repo_root)"
project="${COMPOSE_PROJECT_NAME:-${CI_COMPOSE_PROJECT:-multihub-ci}}"
case "$project" in multihub-ci|multihub-ci-[A-Za-z0-9_-]*) ;; *) die "refusing to touch compose project '$project' (CI projects are named multihub-ci[-<id>])" ;; esac
files="${COMPOSE_FILE:-docker-compose.yml:docker-compose.ci.yml}"

down_project() { # down_project <name>
  COMPOSE_PROJECT_NAME="$1" COMPOSE_FILE="$files" docker compose --profile full down --volumes --remove-orphans
}

case "${1:-}" in
  down) down_project "$project" ;;
  reap)
    for p in $(docker ps -a --format '{{.Label "com.docker.compose.project"}}' | sort -u | grep -E '^multihub-ci(-[A-Za-z0-9_-]+)?$' || true); do
      [ "$p" = "$project" ] && continue
      log "removing leftover CI project $p"
      down_project "$p"
    done
    ;;
  uploads)
    dir="${UPLOADS_HOST_PATH:-/var/tmp/multihub-ci-uploads}"
    case "$dir" in /var/tmp/multihub-ci-uploads*|/tmp/multihub-ci-uploads*) ;; *) die "UPLOADS_HOST_PATH must be under /var/tmp/multihub-ci-uploads or /tmp/multihub-ci-uploads for cleanup" ;; esac
    if [ -d "$dir" ]; then docker run --rm -v "$dir:/u" busybox:1.37 sh -c 'rm -rf /u/* /u/.[!.]* 2>/dev/null; exit 0'; fi
    ;;
  prune)
    docker image prune --force
    docker builder prune --force --filter 'until=72h'
    ;;
  *) die "usage: ci-stack.sh down|reap|uploads|prune" ;;
esac
