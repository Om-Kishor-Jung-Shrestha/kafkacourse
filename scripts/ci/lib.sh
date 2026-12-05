#!/usr/bin/env bash
# Shared helpers for scripts/ci/*.sh. Source it:  source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
# Rules every caller follows: never `set -x`, never pass a token as an argument, never print an environment dump.
set -euo pipefail
set +x

log()  { printf '[ci] %s\n' "$*"; }
warn() { printf '[ci] WARNING: %s\n' "$*" >&2; }
die()  { printf '[ci] ERROR: %s\n' "$*" >&2; exit 1; }

# require_env NAME... — fails (naming the variables, never their values) when one is unset or empty.
require_env() {
  local name missing=()
  for name in "$@"; do
    if [ -z "${!name:-}" ]; then missing+=("$name"); fi
  done
  if [ "${#missing[@]}" -gt 0 ]; then die "missing required environment variable(s): ${missing[*]}"; fi
}

# require_cmd NAME... — fails when a tool is not installed on this host.
require_cmd() {
  local c
  for c in "$@"; do command -v "$c" >/dev/null 2>&1 || die "required tool not found on this host: $c"; done
}

# Repository root (scripts/ci/ -> repo root), independent of the caller's cwd.
repo_root() { cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd; }

# AWS authentication is the EC2 instance role ONLY. Static keys in the environment would silently win over the role.
forbid_static_aws_keys() {
  if [ -n "${AWS_ACCESS_KEY_ID:-}" ] || [ -n "${AWS_SECRET_ACCESS_KEY:-}" ] || [ -n "${AWS_SESSION_TOKEN:-}" ]; then
    die "static AWS credentials are present in the environment: this pipeline authenticates with the EC2 instance role only. Unset them."
  fi
}

is_commit_sha() { [[ "${1:-}" =~ ^[0-9a-f]{40}$ ]]; }
is_digest()     { [[ "${1:-}" =~ ^sha256:[0-9a-f]{64}$ ]]; }
