#!/usr/bin/env bash
# ROLLBACK of the dev deployment = `git revert` of the latest deploy commit on branch gitops/dev, pushed; Argo CD then rolls the
# Deployments back to the previous image DIGESTS (still in ECR: immutable tags, 30-image retention).
#   Automatic: the pipeline calls this when the rollout or smoke test fails.   Manual: scripts/ops/rollback.sh
#   GIT_REPO_URL, GIT_USERNAME, GIT_TOKEN   GITOPS_BRANCH (default gitops/dev)   REASON (free text for the commit message)
# What this does NOT undo: database changes. `prisma db push` is applied by the PreSync hook before the new pods start; keep schema changes
# backward compatible (add first, remove later) so the previous image still works against the new schema. See docs/eks/ROLLBACK.md.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_env GIT_REPO_URL GIT_USERNAME GIT_TOKEN
require_cmd git python3
GITOPS_BRANCH=${GITOPS_BRANCH:-gitops/dev}
work=$(mktemp -d); askpass=$(mktemp); trap 'rm -rf "$work" "$askpass"' EXIT
printf '#!/bin/sh\ncase "$1" in *sername*) printf "%%s" "$GIT_USERNAME";; *) printf "%%s" "$GIT_TOKEN";; esac\n' > "$askpass"; chmod 700 "$askpass"
export GIT_ASKPASS="$askpass" GIT_TERMINAL_PROMPT=0
git clone --quiet --no-tags --branch "$GITOPS_BRANCH" "$GIT_REPO_URL" "$work/repo" || die "branch $GITOPS_BRANCH does not exist yet — nothing to roll back"
cd "$work/repo"
git config user.name "jenkins"; git config user.email "jenkins@multihub.local"
target=$(git log -1 --format=%H --grep='^deploy(dev):' -- deploy/dev/kustomization.yaml || true)
[ -n "$target" ] || die "no deploy commit found on $GITOPS_BRANCH"
# Refuse to revert a deploy that was already reverted (prevents flip-flopping): a later rollback commit means it is already undone.
if [ -n "$(git log --format=%H --grep='^rollback(dev):' "${target}..HEAD" -- deploy/dev/kustomization.yaml)" ]; then
  die "the latest deploy commit ${target:0:12} has already been rolled back"
fi
git revert --no-edit "$target" >/dev/null || { git revert --abort 2>/dev/null || true; die "revert of ${target:0:12} conflicted — roll back by hand (docs/eks/ROLLBACK.md)"; }
git commit --amend --quiet -m "rollback(dev): revert ${target:0:12}" -m "${REASON:-automatic rollback after a failed rollout}"
git push --quiet origin "$GITOPS_BRANCH"
log "pushed rollback of ${target:0:12} to $GITOPS_BRANCH"
# Which images should be running now?
python3 - deploy/dev/kustomization.yaml > "$work/expected.env" <<'PY'
import re, sys
t = open(sys.argv[1]).read()
for var, name in (("BACKEND", "multihub-backend"), ("FRONTEND", "multihub-frontend")):
    m = re.search(r"- name: ECR_REGISTRY/" + name + r"\n\s+newName: ([^\n]+)\n\s+digest: (sha256:[0-9a-f]{64})", t)
    print(f"{var}_IMAGE={m.group(1)}@{m.group(2)}")
PY
cp "$work/expected.env" "${ROLLBACK_EXPECTED_FILE:-/dev/null}" 2>/dev/null || true
cat "$work/expected.env"
