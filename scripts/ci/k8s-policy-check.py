#!/usr/bin/env python3
"""Policy checks on rendered manifests (kustomize build output): fails on committed secrets, :latest / untagged images,
missing resource limits and missing probes on long-running workloads."""
import sys, yaml

bad = []
def containers(spec):
    return (spec.get("initContainers") or []) + (spec.get("containers") or [])

for doc in yaml.safe_load_all(open(sys.argv[1])):
    if not doc: continue
    kind, name = doc.get("kind"), doc.get("metadata", {}).get("name")
    if kind == "Secret" and doc.get("data") or (kind == "Secret" and doc.get("stringData")):
        bad.append(f"{kind}/{name}: Secret with data committed to Git")
    tpl = None
    if kind in ("Deployment", "StatefulSet", "DaemonSet", "Job"):
        tpl = doc["spec"]["template"]["spec"]
    if not tpl: continue
    for c in containers(tpl):
        img = c.get("image", "")
        tag = img.rsplit("/", 1)[-1]
        if "@sha256:" not in img and (":" not in tag or tag.endswith(":latest")):
            bad.append(f"{kind}/{name}/{c['name']}: image '{img}' is not pinned")
        if not (c.get("resources") or {}).get("limits"):
            bad.append(f"{kind}/{name}/{c['name']}: no resource limits")
    if kind in ("Deployment", "StatefulSet"):
        for c in tpl.get("containers", []):
            if "readinessProbe" not in c and "startupProbe" not in c:
                bad.append(f"{kind}/{name}/{c['name']}: no readiness/startup probe")
for b in bad: print("POLICY:", b)
sys.exit(1 if bad else 0)
