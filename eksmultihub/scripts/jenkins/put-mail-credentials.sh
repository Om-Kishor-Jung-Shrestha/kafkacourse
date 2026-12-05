#!/usr/bin/env bash
# Stores the Gmail APP PASSWORD for Jenkins build e-mails in AWS SSM Parameter Store (SecureString), from YOUR machine, then tells you how to load it.
#   GMAIL_USER, GMAIL_APP_PASSWORD (Google Account → Security → 2-Step Verification → App passwords), ALERT_EMAIL_TO (default GMAIL_USER), AWS_REGION
# The password never appears on a command line or in output (it goes through a 0600 temp file).
set -euo pipefail
: "${GMAIL_USER:?}" "${AWS_REGION:?}"
if [ -z "${GMAIL_APP_PASSWORD:-}" ]; then [ -t 0 ] || { echo "set GMAIL_APP_PASSWORD" >&2; exit 1; }; read -rsp "Gmail app password (hidden): " GMAIL_APP_PASSWORD; echo; fi
umask 077; tmp=$(mktemp); trap 'shred -u "$tmp" 2>/dev/null || rm -f "$tmp"' EXIT
put() { printf '%s' "$3" > "$tmp"; aws ssm put-parameter --region "$AWS_REGION" --name "$1" --type "$2" --overwrite --value "file://$tmp" >/dev/null; }
put /multihub/ci/gmail-username String "$GMAIL_USER"
put /multihub/ci/gmail-app-password SecureString "${GMAIL_APP_PASSWORD// /}"
put /multihub/ci/alert-email-to String "${ALERT_EMAIL_TO:-$GMAIL_USER}"
echo "Stored. Load it into Jenkins: ssh to the controller, then:  sudo /usr/local/sbin/refresh-git-credentials && sudo systemctl restart jenkins"
