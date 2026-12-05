#!/usr/bin/env bash
# Rewrites the three image digests in deploy/dev/kustomization.yaml (the only thing a deployment changes).
#   BACKEND_DIGEST FRONTEND_DIGEST MIGRATE_DIGEST   each sha256:<64 hex>
# Usage: scripts/gitops/set-images.sh [path/to/kustomization.yaml]
set -euo pipefail
f=${1:-deploy/dev/kustomization.yaml}
: "${BACKEND_DIGEST:?}" "${FRONTEND_DIGEST:?}" "${MIGRATE_DIGEST:?}"
export BACKEND_DIGEST FRONTEND_DIGEST MIGRATE_DIGEST
python3 - "$f" <<'PY'
import os, re, sys
path = sys.argv[1]
text = open(path).read()
for image, var in (("multihub-backend-migrate", "MIGRATE_DIGEST"), ("multihub-backend", "BACKEND_DIGEST"), ("multihub-frontend", "FRONTEND_DIGEST")):
    digest = os.environ[var]
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
        sys.exit(f"{var} is not a sha256 digest")
    pattern = re.compile(r"(- name: ECR_REGISTRY/" + re.escape(image) + r"\n\s+newName: [^\n]+\n\s+digest: )sha256:[0-9a-f]{64}")
    text, n = pattern.subn(lambda m: m.group(1) + digest, text)
    if n != 1:
        sys.exit(f"image entry for {image} not found exactly once in {path}")
open(path, "w").write(text)
print("digests updated in", path)
PY
