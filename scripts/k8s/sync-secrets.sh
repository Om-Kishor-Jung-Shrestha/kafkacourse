#!/usr/bin/env bash
# Builds Secret multihub-dev/multihub-backend-env from AWS Secrets Manager (default secret name: omkafkacourse) and the generated
# in-cluster passwords. Run from any host whose AWS identity (EC2 instance role) may read the secret — the Jenkins agent does this
# before each deploy (stage "Sync secrets"). Values are never printed or written to disk; they travel through a pipe to kubectl.
#   AWS_SECRET_ID (default omkafkacourse)   AWS_REGION (required)   SECRETS_ALLOW_FALLBACK=true only for a first smoke test
# Required keys in the AWS secret: JWT_ACCESS_SECRET, JWT_REFRESH_SECRET. DATABASE_URL / DIRECT_DATABASE_URL / REDIS_URL are derived from
# the in-cluster Postgres / Redis passwords unless the AWS secret defines them.
set -euo pipefail
: "${AWS_REGION:?AWS_REGION is required}"
AWS_SECRET_ID=${AWS_SECRET_ID:-omkafkacourse}
NS=${NAMESPACE:-multihub-dev}
for c in aws kubectl python3; do command -v "$c" >/dev/null || { echo "$c not found" >&2; exit 1; }; done
[ -z "${AWS_ACCESS_KEY_ID:-}" ] || { echo "static AWS keys present in the environment — this deploy uses the instance role only" >&2; exit 1; }

sec() { kubectl -n "$1" get secret "$2" -o "jsonpath={.data.$3}" | base64 -d; }
PG_USER=$(sec multihub-dev postgres-auth POSTGRES_USER); PG_PASS=$(sec multihub-dev postgres-auth POSTGRES_PASSWORD); PG_DB=$(sec multihub-dev postgres-auth POSTGRES_DB)
REDIS_PASS=$(sec multihub-dev redis-auth password)

SECRET_JSON=$(aws secretsmanager get-secret-value --region "$AWS_REGION" --secret-id "$AWS_SECRET_ID" --query SecretString --output text) \
  || { echo "could not read AWS secret '$AWS_SECRET_ID' (check the instance role and the name; values were not printed)" >&2; exit 2; }

export NS PG_USER PG_PASS PG_DB REDIS_PASS
printf '%s' "$SECRET_JSON" | python3 -c '
import sys, json, os, urllib.parse as up
try:
    data = json.loads(sys.stdin.read())
except Exception:
    sys.exit("the AWS secret is not a JSON object")
if not isinstance(data, dict): sys.exit("the AWS secret must be a flat JSON object")
for k in ("JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"):
    if not data.get(k): sys.exit("missing required key in the AWS secret: " + k)
    if str(data[k]).startswith("dev_"): sys.exit(k + " is a development placeholder — refusing to deploy it")
u, p, d = (up.quote(os.environ[x], safe="") for x in ("PG_USER", "PG_PASS", "PG_DB"))
data.setdefault("DIRECT_DATABASE_URL", f"postgresql://{u}:{p}@postgres.data.svc.cluster.local:5432/{d}")
data.setdefault("DATABASE_URL", f"postgresql://{u}:{p}@postgres.data.svc.cluster.local:5432/{d}?connection_limit=25&pool_timeout=10")
data.setdefault("REDIS_URL", "redis://:" + up.quote(os.environ["REDIS_PASS"], safe="") + "@redis.data.svc.cluster.local:6379")
print(json.dumps({"apiVersion": "v1", "kind": "Secret", "metadata": {"name": "multihub-backend-env", "namespace": os.environ["NS"], "labels": {"app.kubernetes.io/part-of": "multihub"}},
                  "type": "Opaque", "stringData": {k: str(v) for k, v in data.items()}}))
' | kubectl apply -f - >/dev/null
echo "Secret $NS/multihub-backend-env synchronised from AWS secret '$AWS_SECRET_ID' ($(printf '%s' "$SECRET_JSON" | python3 -c 'import sys,json;print(len(json.load(sys.stdin)))') keys; values not shown)."
