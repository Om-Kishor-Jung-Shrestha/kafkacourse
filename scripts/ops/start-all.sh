#!/usr/bin/env bash
# Safe start: CI servers -> EKS nodes (infra-data=1, application=2) -> EKS access IP -> data node in the SAME zone as the data volumes
# -> data pods Ready -> Argo CD multihub-dev Synced/Healthy. Stop with ./scripts/ops/stop-all.sh
set -uo pipefail
export AWS_REGION=${AWS_REGION:-ap-southeast-2} AWS_DEFAULT_REGION=${AWS_REGION:-ap-southeast-2}
CLUSTER=${CLUSTER:-multihub-eks}
VPC=${VPC:-vpc-03f17973b2f441fe7}
die() { echo "ERROR: $*" >&2; exit 1; }

echo "== 1/7 starting the CI servers"
IDS=$(aws ec2 describe-instances --filters Name=vpc-id,Values="$VPC" Name=instance-state-name,Values=stopped \
  --query 'Reservations[].Instances[?length(not_null(Tags,`[]`)[?Key==`eks:cluster-name`])==`0`].InstanceId' --output text)
echo "found: $IDS"
set -- $IDS
[ "$#" -eq 3 ] || die "expected exactly 3 stopped servers, found $# - nothing started (check the console)"
aws ec2 start-instances --instance-ids $IDS --output text --query 'StartingInstances[].[InstanceId,CurrentState.Name]' || die "start-instances failed"

echo "== 2/7 locating node groups"
NGS=$(aws eks list-nodegroups --cluster-name "$CLUSTER" --query 'nodegroups[]' --output text)
pick() { local m; m=$(printf '%s\n' $NGS | grep -i "$1" || true); [ "$(printf '%s\n' "$m" | grep -c .)" -eq 1 ] || die "node group '$1' not found exactly once in: $NGS"; echo "$m"; }
INFRA_NG=$(pick infra) || exit 1; APP_NG=$(pick application) || exit 1
echo "infra: $INFRA_NG   application: $APP_NG"
scale() { aws eks update-nodegroup-config --cluster-name "$CLUSTER" --nodegroup-name "$1" --scaling-config minSize=0,maxSize=2,desiredSize="$2" --query 'update.status' --output text; }
scale "$INFRA_NG" 1 || die "could not scale infra"
scale "$APP_NG" 2 || die "could not scale application"   # 2 nodes = one per zone (ASG balances), needed for the volumes in 2a AND 2b

echo "== 3/7 EKS access IP"
MYIP=$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')
ALLOWED=$(aws eks describe-cluster --name "$CLUSTER" --query 'cluster.resourcesVpcConfig.publicAccessCidrs' --output text)
echo "your IP: $MYIP   allowed: $ALLOWED"
if ! printf '%s\n' $ALLOWED | grep -qx "$MYIP/32"; then
  echo "updating the access list to $MYIP/32"
  aws eks update-cluster-config --name "$CLUSTER" --resources-vpc-config publicAccessCidrs="$MYIP/32" --query 'update.status' --output text
  sleep 20; aws eks wait cluster-active --name "$CLUSTER"
fi
aws eks update-kubeconfig --name "$CLUSTER" >/dev/null || die "update-kubeconfig failed"

echo "== 4/7 waiting for 3 Ready nodes (up to ~10 min)"
for i in $(seq 1 40); do
  READY=$(kubectl get nodes --no-headers 2>/dev/null | awk '$2=="Ready"' | wc -l)
  echo "ready nodes: $READY/3"; [ "$READY" -ge 3 ] && break; sleep 15
done
[ "${READY:-0}" -ge 3 ] || die "nodes did not become Ready in time"

echo "== 5/7 data node must be in the same zone as the data volumes"
infra_zone() { kubectl get nodes -l workload=infra-data --no-headers -o custom-columns='Z:.metadata.labels.topology\.kubernetes\.io/zone' 2>/dev/null | head -1; }
PVZ=$(kubectl get pv -o jsonpath='{range .items[?(@.spec.claimRef.name=="data-postgres-0")]}{.spec.nodeAffinity.required.nodeSelectorTerms[0].matchExpressions[0].values[0]}{end}' 2>/dev/null)
echo "postgres volume zone: ${PVZ:-<none yet>}"
if [ -n "$PVZ" ]; then
  for try in 1 2 3 4 5 6 7 8; do
    Z=$(infra_zone); echo "attempt $try: infra node zone = '${Z:-none}'"
    [ "$Z" = "$PVZ" ] && { echo "zones match"; break; }
    [ "$try" -eq 8 ] && die "infra node never landed in $PVZ - pin the node group to that zone in Terraform (see the notes)"
    echo "zone mismatch - restarting the infra node (data is not touched)"
    aws eks wait nodegroup-active --cluster-name "$CLUSTER" --nodegroup-name "$INFRA_NG"
    scale "$INFRA_NG" 0 >/dev/null
    while [ -n "$(infra_zone)" ]; do sleep 15; done
    aws eks wait nodegroup-active --cluster-name "$CLUSTER" --nodegroup-name "$INFRA_NG"
    scale "$INFRA_NG" 1 >/dev/null
    until [ -n "$(infra_zone)" ]; do sleep 15; done
  done
fi

echo "== 6/7 waiting for the data pods (postgres, kafka, redis) - up to 10 min"
for p in postgres-0 kafka-0 redis-0; do
  kubectl -n data wait --for=condition=Ready pod/$p --timeout=600s || echo "WARNING: $p not Ready - run: kubectl -n data describe pod $p"
done

echo "== 7/7 Argo CD multihub-dev (up to 10 min)"
kubectl -n argocd annotate application multihub-dev argocd.argoproj.io/refresh=hard --overwrite >/dev/null 2>&1 || true
for i in $(seq 1 40); do
  S=$(kubectl -n argocd get application multihub-dev -o jsonpath='{.status.sync.status}/{.status.health.status}' 2>/dev/null)
  echo "multihub-dev: ${S:-unknown}"; [ "$S" = "Synced/Healthy" ] && break; sleep 15
done
kubectl get nodes -L topology.kubernetes.io/zone
kubectl -n argocd get applications
kubectl get pods -A --no-headers | awk '$4!="Running" && $4!="Completed"' | head -20
if [ "${S:-}" != "Synced/Healthy" ]; then
  echo "NOTE: multihub-dev is not Synced/Healthy yet. Check: kubectl -n multihub-dev get pods ; kubectl -n multihub-dev get jobs"
  echo "      A pre-sync hook (backend-migrate) can wait for Postgres. If every pod is Running and Argo still says 'waiting for completion of hook', send me:"
  echo "      kubectl -n argocd get application multihub-dev -o jsonpath='{.status.operationState.phase} {.status.operationState.message}'"
fi
echo "done. Give SonarQube and Jenkins about 3 minutes, then check the docker-agent node in Jenkins."
