#!/usr/bin/env bash
# Starts the 3 CI servers, brings the nodes back (infra-data=1, application=2), fixes the EKS access IP if your home IP changed.
set -euo pipefail
export AWS_REGION=${AWS_REGION:-ap-southeast-2} AWS_DEFAULT_REGION=${AWS_REGION:-ap-southeast-2}
CLUSTER=${CLUSTER:-multihub-eks}
VPC=${VPC:-vpc-03f17973b2f441fe7}

echo "== 1/5 starting the CI servers"
IDS=$(aws ec2 describe-instances --filters Name=vpc-id,Values="$VPC" Name=instance-state-name,Values=stopped \
  --query 'Reservations[].Instances[?length(not_null(Tags,`[]`)[?Key==`eks:cluster-name`])==`0`].InstanceId' --output text)
echo "found: $IDS"
set -- $IDS
if [ "$#" -ne 3 ]; then echo "expected exactly 3 stopped servers, found $# - not starting anything (check the console)"; exit 1; fi
aws ec2 start-instances --instance-ids $IDS --output text --query 'StartingInstances[].[InstanceId,CurrentState.Name]'

echo "== 2/5 scaling node groups (infra-data=1, application=2)"
NGS=$(aws eks list-nodegroups --cluster-name "$CLUSTER" --query 'nodegroups[]' --output text)
scale() { # scale <name-pattern> <desired>
  local m; m=$(printf '%s\n' $NGS | grep -i "$1" || true)
  if [ "$(printf '%s\n' "$m" | grep -c .)" -ne 1 ]; then echo "node group for '$1' not found exactly once in: $NGS"; exit 1; fi
  aws eks update-nodegroup-config --cluster-name "$CLUSTER" --nodegroup-name "$m" \
    --scaling-config minSize=0,maxSize=2,desiredSize="$2" --query 'update.status' --output text
}
scale infra 1
scale application 2

echo "== 3/5 EKS access IP"
MYIP=$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')
ALLOWED=$(aws eks describe-cluster --name "$CLUSTER" --query 'cluster.resourcesVpcConfig.publicAccessCidrs' --output text)
echo "your IP: $MYIP   allowed: $ALLOWED"
if ! printf '%s\n' $ALLOWED | grep -qx "$MYIP/32"; then
  echo "updating the access list to $MYIP/32"
  aws eks update-cluster-config --name "$CLUSTER" --resources-vpc-config publicAccessCidrs="$MYIP/32" --query 'update.status' --output text
  sleep 20; aws eks wait cluster-active --name "$CLUSTER"
fi
aws eks update-kubeconfig --name "$CLUSTER" >/dev/null

echo "== 4/5 waiting for 3 Ready nodes (up to ~10 min)"
for i in $(seq 1 40); do
  READY=$(kubectl get nodes --no-headers 2>/dev/null | awk '$2=="Ready"' | wc -l || true)
  echo "ready nodes: $READY/3"
  [ "$READY" -ge 3 ] && break
  sleep 15
done

echo "== 5/5 status"
kubectl get nodes -L topology.kubernetes.io/zone
kubectl get pods -A --no-headers | awk '$4!="Running" && $4!="Completed"' | head -20
echo "done. Pods stuck Pending with a volume-zone error need their volume claim recreated. Wait ~3 min for SonarQube/Jenkins, then check the docker-agent node."
