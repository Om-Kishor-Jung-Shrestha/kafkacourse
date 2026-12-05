#!/usr/bin/env bash
# Diagnoses "AWS S3 / Cloudinary: Not configured" in Admin → Storage. Prints only set / EMPTY — never secret values.
set -uo pipefail
cd "$(dirname "$0")/.."
HERE="$(pwd)"
HOST_ENV=/opt/environments/multihub/.env
VARS=(STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET FRONTEND_URL STORAGE_PROVIDER AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_S3_REGION AWS_S3_BUCKET CLOUDINARY_CLOUD_NAME CLOUDINARY_API_KEY CLOUDINARY_API_SECRET)
ok(){ printf '  \033[32m✔\033[0m %s\n' "$*"; }; bad(){ printf '  \033[31m✖\033[0m %s\n' "$*"; }; warn(){ printf '  \033[33m!\033[0m %s\n' "$*"; }

val_in_file(){ # $1=file $2=VAR  → prints the value (last assignment wins) without quotes/comments
  grep -E "^[[:space:]]*(export[[:space:]]+)?$2[[:space:]]*=" "$1" 2>/dev/null | tail -1 | sed -E 's/^[^=]*=//; s/[[:space:]]+#.*$//; s/^[[:space:]]+//; s/[[:space:]]+$//; s/^"(.*)"$/\1/; s/^'"'"'(.*)'"'"'$/\1/' | tr -d '\r'
}

echo "1) Settings files the backend reads (later wins): ./.env  ./multihub.env  $HOST_ENV"
FILES=(); for f in .env multihub.env "$HOST_ENV"; do [ -f "$f" ] && FILES+=("$f"); done
if [ ${#FILES[@]} -eq 0 ]; then
  warn "No settings file found (fine for a pure local demo: mock checkout, local storage). To enable Stripe / S3 / Cloudinary:"
  echo "      cp .env.example .env   # edit it, then:  docker compose up -d --force-recreate backend"
else
  for f in "${FILES[@]}"; do
    ok "$f exists ($(wc -c < "$f") bytes, owner $(stat -c %U "$f"), mode $(stat -c %a "$f"))"
    grep -q $'\r' "$f" && warn "$f has Windows line endings (CRLF) — setup-env.sh strips them"
  done
  for v in "${VARS[@]}"; do
    found=""; for f in "${FILES[@]}"; do x="$(val_in_file "$f" "$v")"; [ -n "$x" ] && found="$found $f"; done
    if [ -n "$found" ]; then ok "$v: set in$found"; else case "$v" in STORAGE_PROVIDER|FRONTEND_URL|STRIPE_WEBHOOK_SECRET) ;; *) warn "$v: not set in any file";; esac; fi
  done
fi

echo; echo "2) Docker itself"
DOCKER_BIN="$(command -v docker || true)"; REAL="$(readlink -f "$DOCKER_BIN" 2>/dev/null || true)"
if [ -z "$DOCKER_BIN" ]; then bad "docker not found"; else
  ok "$DOCKER_BIN → $REAL ($(docker compose version --short 2>/dev/null || echo 'compose ?'))"
  case "$REAL$DOCKER_BIN" in *snap*) warn "SNAP-packaged Docker: it cannot read hidden files such as .env in your home folder. Use multihub.env (non-hidden) — that is exactly why it is supported now.";; esac
fi
for v in COMPOSE_ENV_FILES COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_DISABLE_ENV_FILE COMPOSE_PROFILES AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_S3_BUCKET CLOUDINARY_API_KEY; do
  [ "${!v+x}" = x ] && warn "$v is exported in your shell and can interfere — run: unset $v"
done

echo; echo "3) The RUNNING backend container"
cid="$(docker compose ps -q backend 2>/dev/null | head -1)"
if [ -z "$cid" ]; then bad "backend is not running. Start it:  docker compose up -d backend"; else
  wd="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$cid" 2>/dev/null)"
  [ "$wd" = "$HERE" ] && ok "created from this folder" || bad "created from a DIFFERENT folder: $wd  → docker compose down && docker compose up -d --build"
  ok "container created: $(docker inspect -f '{{.Created}}' "$cid" | cut -c1-19)  (anything you edited AFTER this needs: docker compose up -d --force-recreate backend)"
  for v in "${VARS[@]}"; do
    x="$(docker exec "$cid" sh -c "printenv $v" 2>/dev/null | tr -d '\r\n')"
    if [ -n "$x" ]; then ok "$v inside container: set"; else warn "$v inside container: EMPTY / not set"; fi
  done
  echo; echo "   What the backend itself reports (the same data the Admin → Storage page uses):"
  docker exec "$cid" node -e "
    const e=require('/app/dist/config/env.js').env||{};
    const f=(k)=>e[k]?'set':'EMPTY';
    console.log('   s3 → key:'+f('awsAccessKeyId')+' secret:'+f('awsSecretAccessKey')+' bucket:'+f('awsS3Bucket')+' region:'+(e.awsS3Region||'?'));
    console.log('   cloudinary → name:'+f('cloudinaryCloudName')+' key:'+f('cloudinaryApiKey')+' secret:'+f('cloudinaryApiSecret'));" 2>/dev/null || echo "   (skipped: backend is running in watch mode without /app/dist — the printenv lines above are authoritative)"
fi
echo; echo "Payments mode the backend booted with:"; docker compose logs backend 2>/dev/null | grep -o "Payments: [^\"]*" | tail -1 | sed "s/^/  /"
echo; echo "If a file shows ✔ in step 1 but the container shows EMPTY in step 3:  docker compose up -d --force-recreate backend  and run this again."
