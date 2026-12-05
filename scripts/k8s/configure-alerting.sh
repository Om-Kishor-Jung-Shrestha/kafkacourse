#!/usr/bin/env bash
# Turns on e-mail alerting through Gmail. Builds the Alertmanager configuration (with the Gmail APP PASSWORD) and stores it ONLY in the
# in-cluster Secret monitoring/alertmanager-config — never in Git, never on disk, never printed.
#   GMAIL_USER          the Gmail address that SENDS the alerts (needs 2-Step Verification on)
#   GMAIL_APP_PASSWORD  a 16-character Google *App password* (Google Account → Security → 2-Step Verification → App passwords). NOT your login password.
#   ALERT_EMAIL_TO      comma-separated recipients (default: GMAIL_USER)
# If GMAIL_APP_PASSWORD is not set and a terminal is attached, it is asked for with echo off.
# Usage: GMAIL_USER=me@gmail.com ALERT_EMAIL_TO=me@gmail.com scripts/k8s/configure-alerting.sh [--test]
set -euo pipefail
: "${GMAIL_USER:?set GMAIL_USER}"
if [ -z "${GMAIL_APP_PASSWORD:-}" ]; then
  [ -t 0 ] || { echo "set GMAIL_APP_PASSWORD (or run in a terminal to be prompted)" >&2; exit 1; }
  read -rsp "Gmail app password (input hidden): " GMAIL_APP_PASSWORD; echo
fi
GMAIL_APP_PASSWORD=${GMAIL_APP_PASSWORD// /} # Google shows it in groups of 4 with spaces
ALERT_EMAIL_TO=${ALERT_EMAIL_TO:-$GMAIL_USER}
export GMAIL_USER GMAIL_APP_PASSWORD ALERT_EMAIL_TO
python3 - <<'PY' | kubectl apply -f - >/dev/null
import json, os
to = [a.strip() for a in os.environ["ALERT_EMAIL_TO"].split(",") if a.strip()]
sender = os.environ["GMAIL_USER"]
def q(v): return json.dumps(v)  # JSON strings are valid YAML scalars (safe quoting of any character)
receivers = "\n".join(f"      - to: {q(a)}\n        send_resolved: true\n        headers:\n          subject: {q('[MultiHub {{ .Status | toUpper }}] {{ .GroupLabels.alertname }} ({{ .CommonLabels.severity }})')}\n        html: {q('<h3>{{ .Status | toUpper }}: {{ .GroupLabels.alertname }}</h3>{{ range .Alerts }}<p><b>{{ .Annotations.summary }}</b><br>{{ .Annotations.description }}<br><small>{{ .Labels.namespace }} {{ .Labels.pod }} since {{ .StartsAt }}</small></p>{{ end }}')}" for a in to)
cfg = f"""global:
  smtp_smarthost: "smtp.gmail.com:587"
  smtp_from: {q(sender)}
  smtp_auth_username: {q(sender)}
  smtp_auth_password: {q(os.environ["GMAIL_APP_PASSWORD"])}
  smtp_require_tls: true
route:
  receiver: email
  group_by: [alertname, namespace]
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 12h
  routes:
    - matchers: [severity="critical"]
      receiver: email
      group_wait: 10s
      repeat_interval: 4h
inhibit_rules:
  - source_matchers: [severity="critical"]
    target_matchers: [severity="warning"]
    equal: [alertname, namespace]
receivers:
  - name: email
    email_configs:
{receivers}
"""
print(json.dumps({"apiVersion": "v1", "kind": "Secret", "metadata": {"name": "alertmanager-config", "namespace": "monitoring", "labels": {"app.kubernetes.io/part-of": "multihub"}}, "type": "Opaque", "stringData": {"alertmanager.yml": cfg}}))
PY
kubectl -n monitoring rollout restart deploy/alertmanager >/dev/null
kubectl -n monitoring rollout status deploy/alertmanager --timeout=120s
echo "Alertmanager now e-mails ${ALERT_EMAIL_TO} from ${GMAIL_USER} (password stored only in the cluster Secret)."
if [ "${1:-}" = "--test" ]; then scripts/k8s/test-alert.sh; fi
