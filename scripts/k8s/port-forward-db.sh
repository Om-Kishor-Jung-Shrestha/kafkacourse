#!/usr/bin/env bash
# Opens the databases on YOUR laptop through encrypted `kubectl port-forward` tunnels (nothing is exposed to the internet).
# Local ports are deliberately NOT the defaults, so they never clash with a Postgres/Redis already installed on the laptop.
#   Postgres  localhost:15432   Redis  localhost:16379      (Ctrl-C stops both)
# DataGrip: New > Data source > PostgreSQL (host localhost, port 15432) / Redis (host localhost, port 16379).
# Logins: scripts/k8s/show-ops-credentials.sh   (Postgres user/password/database, Redis password)
set -euo pipefail
pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT INT TERM
fwd() { kubectl -n "$1" port-forward "svc/$2" "$3:$4" --address 127.0.0.1 >/dev/null & pids+=($!); printf '  %-10s localhost:%s\n' "$2" "$3"; }
for p in 15432 16379; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$p") 2>/dev/null; then echo "port $p is already in use on this laptop — edit the port in this script"; exit 1; fi
done
echo "Tunnels (Ctrl-C to stop):"
fwd data postgres 15432 5432
fwd data redis 16379 6379
wait
