#!/usr/bin/env bash
# Runs the test suites, each in its own container, and prints a PASSED / FAILED / BLOCKED summary.
#
#   ./scripts/test.sh all                       # THE ENTIRE SUITE: backend unit+api+integration, frontend unit+integration+api,
#                                               #   real-broker events, quality gate (lint·tsc·build) and browser E2E
#   ./scripts/test.sh fast                      # everything except events, quality and E2E (the quick inner loop)
#   ./scripts/test.sh backend | frontend | quality
#   ./scripts/test.sh backend-unit | backend-api | backend-integration | backend-quality
#   ./scripts/test.sh frontend-unit | frontend-integration | frontend-api | frontend-quality
#   ./scripts/test.sh events                    # REAL brokers: Dapr SDK + sidecar + Kafka + Redis Streams (own throw-away stack)
#   ./scripts/test.sh e2e                       # Playwright against the running app (started automatically if it is not running)
#   ./scripts/test.sh clean                     # remove test containers, networks and node_modules volumes
#
# Several targets can be combined (duplicates run once):   ./scripts/test.sh backend-unit e2e
# E2E starts `docker compose up -d --build --wait` itself when the app is down, and stops it again afterwards
# (set KEEP_APP_UP=1 to leave it running). An app that was already running is never touched.
set -uo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f docker-compose.test.yml)

# Containers run as a NON-ROOT user whose uid/gid equal yours, so everything they write into your checkout (junit reports, the
# Playwright report) is owned by YOU — never root. (Skipped when this script itself is run as root: the image then keeps uid 1000.)
if [ "$(id -u)" -ne 0 ]; then export HOST_UID="$(id -u)" HOST_GID="$(id -g)"; fi
# The only writable mounts. Created here, as you, so Docker never creates them as root.
mkdir -p backend/reports frontend/reports frontend/tests/e2e/artifacts
declare -a RESULTS=()
declare -A SEEN=()
FAILED=0

banner() { echo; echo "════════════════════════════════════════════════════════════════"; echo "▶ $1"; echo "════════════════════════════════════════════════════════════════"; }

run_one() {
  local svc="$1"
  banner "$svc"
  if ! "${COMPOSE[@]}" build "$svc"; then RESULTS+=("BLOCKED  $svc (image build failed — see output)"); FAILED=1; return; fi
  "${COMPOSE[@]}" run --rm "$svc"
  local code=$?
  if [ $code -eq 0 ]; then RESULTS+=("PASSED   $svc")
  elif [ $code -eq 125 ] || [ $code -eq 126 ] || [ $code -eq 127 ]; then RESULTS+=("BLOCKED  $svc (container could not start, exit $code)"); FAILED=1
  else RESULTS+=("FAILED   $svc (exit $code)"); FAILED=1; fi
}

run_events() {
  local svc=backend-dapr-e2e
  banner "events  (Dapr SDK → sidecar → Kafka + Redis Streams)"
  if ! "${COMPOSE[@]}" build "$svc"; then RESULTS+=("BLOCKED  events (image build failed — see output)"); FAILED=1; return; fi
  # `up` (not `run`): the sidecar reaches the test container by its SERVICE NAME, which `run` does not register.
  "${COMPOSE[@]}" up --abort-on-container-exit --exit-code-from "$svc" "$svc"
  local code=$?
  "${COMPOSE[@]}" --profile events down -v --remove-orphans >/dev/null 2>&1
  if [ $code -eq 0 ]; then RESULTS+=("PASSED   events")
  elif [ $code -eq 125 ] || [ $code -eq 126 ] || [ $code -eq 127 ]; then RESULTS+=("BLOCKED  events (could not start, exit $code)"); FAILED=1
  else RESULTS+=("FAILED   events (exit $code)"); FAILED=1; fi
}

# The browser tests need the real application (frontend :80 + Kong :8000).
app_is_up() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS -o /dev/null --max-time 5 http://localhost/nginx-health && curl -fsS -o /dev/null --max-time 5 http://localhost:8000/api/courses
  else
    wget -q --spider --timeout=5 http://localhost/nginx-health && wget -q --spider --timeout=5 http://localhost:8000/api/courses
  fi 2>/dev/null
}

# Free disk space: a full disk makes file uploads (and nothing else) answer 500 — which looked like a random E2E failure.
preflight_e2e() {
  local p avail_kb
  for p in / "${UPLOADS_HOST_PATH:-/opt/multihub/uploads}"; do
    [ -e "$p" ] || continue
    avail_kb=$(df -Pk "$p" 2>/dev/null | awk 'NR==2{print $4}')
    if [ -n "$avail_kb" ] && [ "$avail_kb" -lt 2097152 ]; then
      echo "⚠ only $((avail_kb/1024)) MB free on $p — uploads and image builds fail below ~2 GB.  Free space:  docker system prune -af && docker builder prune -af"
    fi
  done
}

# After a failed E2E run, keep what the backend logged (the stack is stopped right afterwards and its logs would be gone).
dump_backend_errors() {
  local out=frontend/tests/e2e/artifacts/backend-errors.log
  docker compose logs --no-color --tail=1500 backend 2>/dev/null | grep -Ei '"level":(50|60)|\bERROR\b|\bERR\b|exception|ENOSPC|EACCES|EPERM' > "$out" || true
  echo; echo "• backend errors during the E2E run (full list: $out)"
  if [ -s "$out" ]; then tail -n 40 "$out" | cut -c1-400; else echo "  (none logged)"; fi
  echo "• disk:"; df -h / "${UPLOADS_HOST_PATH:-/opt/multihub/uploads}" 2>/dev/null | sed 's/^/  /'
}

run_e2e() {
  local started=0
  banner "e2e  (Playwright → the running application)"
  if app_is_up; then
    echo "• the application is already running — using it"
  else
    echo "• the application is not running — starting it:  docker compose up -d --build --wait   (first start takes a few minutes)"
    if ! docker compose up -d --build --wait; then
      RESULTS+=("BLOCKED  e2e (the application stack did not become healthy — try: docker compose ps; docker compose logs backend)"); FAILED=1; return
    fi
    started=1
  fi
  preflight_e2e
  run_one e2e
  case "${RESULTS[-1]}" in PASSED*) ;; *) dump_backend_errors ;; esac
  if [ $started -eq 1 ] && [ "${KEEP_APP_UP:-0}" != "1" ]; then
    echo "• stopping the application stack that this script started (KEEP_APP_UP=1 keeps it running)"
    docker compose down >/dev/null 2>&1 || true
  fi
}

expand() {
  case "$1" in
    # slowest / most demanding last: quality, then E2E (which may have to boot the whole application)
    all)       echo backend-unit backend-api backend-integration frontend-unit frontend-integration frontend-api events backend-quality frontend-quality e2e ;;
    fast)      echo backend-unit backend-api backend-integration frontend-unit frontend-integration frontend-api ;;
    backend)   echo backend-unit backend-api backend-integration ;;
    frontend)  echo frontend-unit frontend-integration frontend-api ;;
    quality)   echo backend-quality frontend-quality ;;
    events|e2e|backend-unit|backend-api|backend-integration|backend-quality|frontend-unit|frontend-integration|frontend-api|frontend-quality) echo "$1" ;;
    *) echo "unknown target: $1  (run ./scripts/test.sh with no arguments for the list)" >&2; exit 2 ;;
  esac
}

if [ $# -eq 0 ]; then sed -n '2,/^set -uo/p' "$0" | sed '$d'; exit 2; fi
if [ "$1" = "clean" ]; then "${COMPOSE[@]}" --profile backend --profile frontend --profile quality --profile e2e --profile events down -v --remove-orphans; exit 0; fi

# Validate every target BEFORE running anything (an `exit` inside $(...) would only leave the subshell and report "ALL GREEN").
for target in "$@"; do expand "$target" >/dev/null || exit 2; done

for target in "$@"; do
  for svc in $(expand "$target"); do
    [ -n "${SEEN[$svc]:-}" ] && continue
    SEEN[$svc]=1
    case "$svc" in events) run_events ;; e2e) run_e2e ;; *) run_one "$svc" ;; esac
  done
done

# the integration suite's throw-away Postgres / Redis are no longer needed
"${COMPOSE[@]}" stop postgres-test redis-test >/dev/null 2>&1 || true

echo; echo "──────────────── summary ────────────────"
printf '%s\n' "${RESULTS[@]}"
echo "─────────────────────────────────────────────"
[ $FAILED -eq 0 ] && echo "ALL GREEN" || echo "SOME SUITES FAILED OR WERE BLOCKED"
exit $FAILED
