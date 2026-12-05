#!/usr/bin/env bash
# Prints the generated operator logins and every UI address. This is the ONLY place passwords are displayed — run it on your own terminal.
set -euo pipefail
DOMAIN=${DOMAIN_NAME:-}
sec() { kubectl -n "$1" get secret "$2" -o "jsonpath={.data.$3}" | base64 -d; }
echo "Browser login (Kong basic-auth, every *.ops.* address):  $(sec monitoring ops-basic-auth username) / $(sec monitoring ops-basic-auth password)"
echo "Grafana login (after the basic-auth prompt):             $(sec monitoring grafana-admin admin-user) / $(sec monitoring grafana-admin admin-password)"
echo "Postgres (Adminer form: System=PostgreSQL, Server=postgres.data.svc.cluster.local):  $(sec data postgres-auth POSTGRES_USER) / $(sec data postgres-auth POSTGRES_PASSWORD)  db=$(sec data postgres-auth POSTGRES_DB)"
echo "Redis password (RedisInsight is pre-configured, you should not need it):  $(sec data redis-auth password)"
if [ -n "$DOMAIN" ]; then
  echo; echo "UIs (allowed operator IPs only):"
  for t in grafana prometheus alertmanager kafka-ui redis-insight adminer alloy dapr; do echo "  https://$t.ops.$DOMAIN"; done
else
  echo; echo "Set DOMAIN_NAME=<your domain> to print the UI addresses too."
fi
