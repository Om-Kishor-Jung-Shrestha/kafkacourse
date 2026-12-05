#!/usr/bin/env bash
# Promotes a build: writes the three image digests into deploy/dev/kustomization.yaml on branch gitops/dev and pushes. Argo CD then syncs.
# The commit contains ONLY the digests (no secrets, no source changes). gitops/* branches are ignored by Jenkins branch discovery,
# so this push cannot trigger a build loop.
#   GIT_REPO_URL, GIT_USERNAME, GIT_TOKEN (Jenkins credentials binding), SOURCE_COMMIT, BACKEND_DIGEST, FRONTEND_DIGEST, MIGRATE_DIGEST
#   GITOPS_BRANCH (default gitops/dev)   BASE_BRANCH (default main: used to create gitops/dev the first time)
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_env GIT_REPO_URL GIT_USERNAME GIT_TOKEN SOURCE_COMMIT BACKEND_DIGEST FRONTEND_DIGEST MIGRATE_DIGEST
require_cmd git python3
is_commit_sha "$SOURCE_COMMIT" || die "SOURCE_COMMIT must be a 40-char commit sha"
GITOPS_BRANCH=${GITOPS_BRANCH:-gitops/dev}; BASE_BRANCH=${BASE_BRANCH:-main}
ROOT=$(repo_root)
work=$(mktemp -d); askpass=$(mktemp); trap 'rm -rf "$work" "$askpass"' EXIT
# The token reaches git only through GIT_ASKPASS (an environment variable read by a tiny script) — never in a URL or argument.
printf '#!/bin/sh\ncase "$1" in *sername*) printf "%%s" "$GIT_USERNAME";; *) printf "%%s" "$GIT_TOKEN";; esac\n' > "$askpass"; chmod 700 "$askpass"
export GIT_ASKPASS="$askpass" GIT_TERMINAL_PROMPT=0
git clone --quiet --no-tags "$GIT_REPO_URL" "$work/repo"
cd "$work/repo"
git config user.name "jenkins"; git config user.email "jenkins@multihub.local"
if git ls-remote --exit-code --heads origin "$GITOPS_BRANCH" >/dev/null 2>&1; then
  git fetch --quiet origin "$GITOPS_BRANCH"; git checkout --quiet -B "$GITOPS_BRANCH" "origin/$GITOPS_BRANCH"
  # keep the manifests in step with main, taking digests from this branch's kustomization afterwards
  git merge --quiet --no-edit -X theirs "origin/$BASE_BRANCH" >/dev/null 2>&1 || { git merge --abort 2>/dev/null || true; die "could not merge $BASE_BRANCH into $GITOPS_BRANCH"; }
else
  git checkout --quiet -B "$GITOPS_BRANCH" "origin/$BASE_BRANCH"
fi
"$ROOT/scripts/gitops/set-images.sh" deploy/dev/kustomization.yaml
git add deploy/dev/kustomization.yaml
if git diff --cached --quiet; then log "digests unchanged — nothing to promote"; exit 0; fi
git commit --quiet -m "deploy(dev): ${SOURCE_COMMIT:0:12}" -m "backend  ${BACKEND_DIGEST}
frontend ${FRONTEND_DIGEST}
migrate  ${MIGRATE_DIGEST}
source   ${SOURCE_COMMIT}"
git push --quiet origin "$GITOPS_BRANCH"
log "promoted ${SOURCE_COMMIT:0:12} to ${GITOPS_BRANCH}"
