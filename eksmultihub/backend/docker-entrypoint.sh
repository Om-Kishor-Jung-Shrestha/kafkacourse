#!/bin/bash
set -e

wait_for() {
  echo "[entrypoint] waiting for $1..."
  until (echo > /dev/tcp/"$1"/"$2") 2>/dev/null; do sleep 1; done
  echo "[entrypoint] $1 is up"
}

# Safety net for BLANK values: a line such as `SMTP_HOST=` in .env overrides infra/env/defaults.env with an empty string, which would
# silently break mail/redirect URLs. `:=` fills the default when the variable is unset OR empty. (Docker-stack defaults.)
: "${FRONTEND_URL:=http://localhost}" "${BASE_URL:=http://localhost:8000}" "${GOOGLE_CALLBACK_URL:=http://localhost:3001/api/auth/google/callback}"
: "${SMTP_HOST:=mailhog}" "${SMTP_PORT:=1025}" "${SMTP_SECURE:=false}" "${SMTP_FROM_EMAIL:=noreply@multihub.dev}" "${SMTP_FROM_NAME:=MultiHub}"
export FRONTEND_URL BASE_URL GOOGLE_CALLBACK_URL SMTP_HOST SMTP_PORT SMTP_SECURE SMTP_FROM_EMAIL SMTP_FROM_NAME

wait_for postgres 5432
wait_for pgbouncer 5432
wait_for redis 6379

# Local storage layout: /opt/application/uploads/{images,videos,documents,resources} — directories 0750, files 0640 (set by the app).
# The host folder is created and handed to this (non-root) user by the one-shot `storage-init` service before we start.
mkdir -p /opt/application/uploads/images /opt/application/uploads/videos /opt/application/uploads/documents /opt/application/uploads/resources
chmod 750 /opt/application/uploads /opt/application/uploads/* 2>/dev/null || true

# Dependencies are baked into the image. The Prisma client is regenerated here (a second or two) so a changed schema.prisma is
# picked up on a plain restart, without rebuilding the image.
echo "[entrypoint] generating prisma client..."
npx prisma generate

echo "[entrypoint] pushing prisma schema (via DIRECT_DATABASE_URL, bypassing pgbouncer)..."
npx prisma db push --skip-generate --accept-data-loss

echo "[entrypoint] seeding database (safe to re-run, upserts only)..."
npx ts-node prisma/seed.ts || echo "[entrypoint] seed skipped/failed, continuing"

echo "[entrypoint] starting NestJS in watch mode..."
exec npm run start:dev
