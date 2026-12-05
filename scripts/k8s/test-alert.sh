#!/usr/bin/env bash
# Sends a synthetic critical alert to Alertmanager so you can confirm the e-mail arrives (within ~1 minute; it resolves itself after 2 minutes).
set -euo pipefail
now=$(date -u +%Y-%m-%dT%H:%M:%SZ); end=$(date -u -d '+2 minutes' +%Y-%m-%dT%H:%M:%SZ)
body='[{"labels":{"alertname":"TestAlert","severity":"critical","namespace":"monitoring"},"annotations":{"summary":"Test alert from scripts/k8s/test-alert.sh","description":"If you can read this e-mail, alerting works."},"startsAt":"'"$now"'","endsAt":"'"$end"'"}]'
kubectl -n monitoring exec deploy/alertmanager -- wget -qO- --header='Content-Type: application/json' --post-data="$body" http://localhost:9093/api/v2/alerts >/dev/null
echo "Test alert sent. Check the inbox (and spam) of ALERT_EMAIL_TO; also https://alertmanager.ops.<domain>."
