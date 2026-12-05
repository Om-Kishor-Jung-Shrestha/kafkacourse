#!/usr/bin/env bash
# Gives Argo CD read access to a PRIVATE Git repository (HTTPS + token). The token is read from the environment and sent to
# kubectl on stdin — it is never an argument, never written to a file, never printed.
#   GIT_REPO_URL, GIT_USERNAME, GIT_TOKEN   (a fine-grained token with read-only "Contents" access is enough)
set -euo pipefail
: "${GIT_REPO_URL:?}" "${GIT_USERNAME:?}" "${GIT_TOKEN:?}"
export GIT_REPO_URL GIT_USERNAME GIT_TOKEN
python3 -c '
import json, os
print(json.dumps({"apiVersion":"v1","kind":"Secret","metadata":{"name":"repo-multihub","namespace":"argocd","labels":{"argocd.argoproj.io/secret-type":"repository"}},
 "type":"Opaque","stringData":{"type":"git","url":os.environ["GIT_REPO_URL"],"username":os.environ["GIT_USERNAME"],"password":os.environ["GIT_TOKEN"]}}))
' | kubectl apply -f - >/dev/null
echo "Argo CD can now read ${GIT_REPO_URL}"
