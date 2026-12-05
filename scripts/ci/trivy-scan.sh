#!/usr/bin/env bash
# Trivy wrapper.
#   scripts/ci/trivy-scan.sh fs            repository scan: SECRETS (HIGH/CRITICAL always fail) + dependency vulnerabilities (reported)
#   scripts/ci/trivy-scan.sh image <ref>   image scan before push (HIGH/CRITICAL with a fix available fail by default)
# Tunables (non-secret):
#   TRIVY_SEVERITY=HIGH,CRITICAL   TRIVY_VULN_EXIT_CODE=0 (fs vulnerabilities: 1 makes them blocking)
#   TRIVY_IMAGE_EXIT_CODE=1        (image vulnerabilities: 0 = report only)
# Reports go to build/trivy/. Findings print rule ids and locations, never matched secret text (--quiet table output).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$(repo_root)"
require_cmd trivy
sev="${TRIVY_SEVERITY:-HIGH,CRITICAL}"
mkdir -p build/trivy
case "${1:-}" in
  fs)
    log "trivy fs: secret scan (blocking)"
    trivy fs --quiet --scanners secret --severity "$sev" --exit-code 1 \
      --skip-dirs node_modules,.next,dist,build,coverage,reports,artifacts,.scannerwork \
      --skip-files '**/*.example,**/.env.example' \
      --format table --output build/trivy/fs-secrets.txt . || { cat build/trivy/fs-secrets.txt >&2; die "Trivy found secrets in the repository (see build/trivy/fs-secrets.txt)"; }
    log "trivy fs: dependency vulnerabilities (exit code ${TRIVY_VULN_EXIT_CODE:-0})"
    trivy fs --quiet --scanners vuln --severity "$sev" --ignore-unfixed --exit-code "${TRIVY_VULN_EXIT_CODE:-0}" \
      --skip-dirs node_modules,.next,dist,build,coverage,reports,artifacts,.scannerwork \
      --format table --output build/trivy/fs-vulns.txt . || { cat build/trivy/fs-vulns.txt >&2; die "Trivy found blocking dependency vulnerabilities (build/trivy/fs-vulns.txt)"; }
    ;;
  image)
    ref="${2:-}"; [ -n "$ref" ] || die "usage: trivy-scan.sh image <reference>"
    out="build/trivy/image-$(printf '%s' "$ref" | tr -c 'A-Za-z0-9._-' '_').txt"
    log "trivy image: $ref (exit code ${TRIVY_IMAGE_EXIT_CODE:-1})"
    trivy image --quiet --severity "$sev" --ignore-unfixed --exit-code "${TRIVY_IMAGE_EXIT_CODE:-1}" --format table --output "$out" "$ref" \
      || { cat "$out" >&2; die "Trivy blocked image $ref (report: $out)"; }
    ;;
  *) die "usage: trivy-scan.sh fs | image <reference>" ;;
esac
