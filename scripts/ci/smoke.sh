#!/usr/bin/env bash
# Post-deploy smoke test through the PUBLIC path (CloudFront → NLB → Kong → services). Needs DNS delegation to be in place.
#   DOMAIN_NAME                    required unless SMOKE_API_URL and SMOKE_APP_URL are both set
#   SMOKE_API_URL / SMOKE_APP_URL  optional overrides (e.g. a port-forward URL)
#   SMOKE_RETRIES=30 SMOKE_INTERVAL=10
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_cmd curl
api="${SMOKE_API_URL:-}"; app="${SMOKE_APP_URL:-}"
if [ -z "$api" ] || [ -z "$app" ]; then require_env DOMAIN_NAME; api="${api:-https://api.${DOMAIN_NAME}}"; app="${app:-https://app.${DOMAIN_NAME}}"; fi
retries="${SMOKE_RETRIES:-30}"; interval="${SMOKE_INTERVAL:-10}"

check() { # check <name> <url> <max-http-code-exclusive>
  local name="$1" url="$2" limit="$3" i code
  for i in $(seq 1 "$retries"); do
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "$url" 2>/dev/null || echo 000)"
    if [ "$code" != "000" ] && [ "$code" -lt "$limit" ]; then log "smoke ok: $name ($code)"; return 0; fi
    log "smoke waiting: $name returned $code (attempt $i/$retries)"; sleep "$interval"
  done
  die "smoke test failed: $name ($url)"
}
check "API  /api/courses" "${api%/}/api/courses" 400
check "APP  /"            "${app%/}/"            500
