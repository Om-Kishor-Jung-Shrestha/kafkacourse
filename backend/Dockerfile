# syntax=docker/dockerfile:1.7
# PRODUCTION image for the NestJS API. The final stage runs as a dedicated NON-ROOT user (uid/gid 10001) — never as root.
# Build:  docker build -t multihub-backend ./backend      (no secrets are needed, or accepted, at build time)

# ── 1. production dependencies only ───────────────────────────────────────────
FROM node:22-bookworm-slim AS prod-deps
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm sh -c 'if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund; else npm install --omit=dev --no-audit --no-fund; fi'

# ── 2. build (dev dependencies, Prisma client generation, TypeScript compile) ──
FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get -y upgrade && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm sh -c 'if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi'
COPY . .
RUN npx prisma generate && npm run build

# ── 2b. migrate: schema-push / seed job image (NOT the default target) ────────
# The runtime image carries production dependencies only, and `prisma` is a devDependency, so it cannot change the schema.
# Kubernetes runs THIS image as a one-shot Job before each rollout:   docker build --target migrate -t <repo>:<sha>-migrate ./backend
# Runs as the same non-root uid/gid (10001). It deliberately has no --accept-data-loss: a destructive schema change FAILS the Job
# (and therefore the deploy) instead of silently dropping data. It is never started as a long-running service.
FROM build AS migrate
RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --home-dir /tmp --shell /usr/sbin/nologin app
ENV NODE_ENV=production HOME=/tmp CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
USER app:app
CMD ["node_modules/.bin/prisma", "db", "push", "--skip-generate"]

# ── 3. runtime: the only stage that ships ─────────────────────────────────────
FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get -y upgrade && apt-get install -y --no-install-recommends openssl ca-certificates tini \
    && rm -rf /var/lib/apt/lists/* \
    # npm/npx/corepack are not needed to run `node dist/main`; removing them drops npm's bundled tar/pacote/sigstore/cross-spawn findings
    && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    # dedicated non-root user + group (fixed ids so volume ownership is predictable)
    && groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app \
    && mkdir -p /app /opt/application/uploads \
    && chown -R app:app /app /opt/application

WORKDIR /app
ENV NODE_ENV=production PORT=3001
# Copied with --chown so nothing in /app is owned by root or writable by anyone but the app user.
COPY --from=prod-deps --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build --chown=app:app /app/dist ./dist
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --from=build --chown=app:app /app/package.json ./package.json

# Switch to the non-root user for everything that follows, including the running process.
USER app:app
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/courses').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main"]
