# syntax=docker/dockerfile:1.7
# PRODUCTION image for the Next.js app (standalone output). The final stage runs as a dedicated NON-ROOT user (uid/gid 10001).
# NEXT_PUBLIC_* values are PUBLIC by definition (they are inlined into the browser bundle) — never pass a secret as a build arg.
#   docker build --build-arg NEXT_PUBLIC_API_URL=https://api.example.com -t multihub-frontend ./frontend

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package*.json ./
COPY scripts ./scripts
RUN --mount=type=cache,target=/root/.npm sh -c 'if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi'

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
ARG NEXT_PUBLIC_API_URL=http://localhost:8000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
# next.config.ts evaluates rewrites() at BUILD time, so the server-side gateway URL is a build arg too (Kubernetes: the backend Service).
ARG API_GATEWAY_URL=http://localhost:8000
ENV API_GATEWAY_URL=$API_GATEWAY_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get -y upgrade && rm -rf /var/lib/apt/lists/* \
    # `node server.js` needs no npm/npx/corepack: removing them drops npm's bundled library findings
    && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    && groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app \
    && mkdir -p /app && chown app:app /app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app:app
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
