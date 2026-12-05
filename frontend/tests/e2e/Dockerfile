# Playwright runner. The base image version MUST equal "@playwright/test" in package.json (1.52.0), otherwise Playwright cannot find
# its browsers. The image is ~730 MB (Chromium + Firefox + WebKit + system libraries) — it is downloaded ONCE and then cached by Docker;
# later runs and rebuilds start in seconds. E2E is its own package: nothing here touches the frontend's dependencies.
FROM mcr.microsoft.com/playwright:v1.52.0-jammy

# Run as a NON-ROOT user whose UID/GID match yours (test.sh passes HOST_UID/HOST_GID), so the reports it writes into your checkout
# belong to you. Chromium needs no root: Playwright launches it with its own sandbox setting.
ARG UID=1000
ARG GID=1000

# Dependencies live OUTSIDE /e2e (at /node_modules, found by Node's normal parent-directory lookup) because docker-compose bind-mounts
# the specs over /e2e — nothing inside /e2e needs to exist in the image, and no node_modules folder ever appears in your checkout.
WORKDIR /deps
COPY package*.json ./
RUN --mount=type=cache,id=multihub-npm-test-e2e-v2,target=/tmp/npm-cache,mode=0777 \
    (npm_config_cache=/tmp/npm-cache npm ci --no-audit --no-fund || npm_config_cache=/tmp/npm-cache npm install --no-audit --no-fund) \
    && ln -s /deps/node_modules /node_modules

RUN (getent group "${GID}" >/dev/null || groupadd -g "${GID}" e2e) \
    && (getent passwd "${UID}" >/dev/null || useradd -m -u "${UID}" -g "${GID}" e2e)

ENV PATH=/deps/node_modules/.bin:$PATH \
    HOME=/tmp \
    CI=true
WORKDIR /e2e
COPY . .
USER ${UID}:${GID}
CMD ["playwright", "test"]
