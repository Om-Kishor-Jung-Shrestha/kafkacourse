#!/usr/bin/env bash
# Stops the 3 CI servers and scales both EKS node groups to 0. The EKS control plane keeps billing (~$2.40/day).
set -euo pipefail
export AWS_REGION=${AWS_REGION:-ap-southeast-2} AWS_DEFAULT_REGION=${AWS_REGION:-ap-southeast-2}
CLUSTER=${CLUSTER:-multihub-eks}
VPC=${VPC:-vpc-03f17973b2f441fe7}

echo "== 1/4 stopping the CI servers (instances in $VPC without an eks:cluster-name tag)"
IDS=$(aws ec2 describe-instances --filters Name=vpc-id,Values="$VPC" Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[?length(not_null(Tags,`[]`)[?Key==`eks:cluster-name`])==`0`].InstanceId' --output text)
echo "found: $IDS"
set -- $IDS
if [ "$#" -ne 3 ]; then echo "expected exactly 3 servers, found $# - not stopping anything (check the console)"; exit 1; fi
aws ec2 stop-instances --instance-ids $IDS --output text --query 'StoppingInstances[].[InstanceId,CurrentState.Name]'

echo "== 2/4 scaling every node group to 0"
for NG in $(aws eks list-nodegroups --cluster-name "$CLUSTER" --query 'nodegroups[]' --output text); do
  aws eks update-nodegroup-config --cluster-name "$CLUSTER" --nodegroup-name "$NG" \
    --scaling-config minSize=0,desiredSize=0 --query 'update.status' --output text
done

echo "== 3/4 releasing nodes stuck in Terminating:Wait (up to ~3 min)"
for i in 1 2 3 4 5 6; do
  sleep 30
  for ASG in $(aws autoscaling describe-auto-scaling-groups --query 'AutoScalingGroups[?contains(AutoScalingGroupName,`eks-`)].AutoScalingGroupName' --output text); do
    for ID in $(aws autoscaling describe-auto-scaling-instances \
        --query "AutoScalingInstances[?AutoScalingGroupName=='$ASG' && LifecycleState=='Terminating:Wait'].InstanceId" --output text); do
      aws autoscaling complete-lifecycle-action --lifecycle-hook-name Terminate-LC-Hook \
        --auto-scaling-group-name "$ASG" --lifecycle-action-result CONTINUE --instance-id "$ID" && echo "released $ID"
    done
  done
done

echo "== 4/4 check: running instances (an empty result means all off)"
aws ec2 describe-instances --filters Name=instance-state-name,Values=running,pending,shutting-down,stopping \
  --query 'Reservations[].Instances[].[InstanceId,InstanceType,State.Name]' --output text
for NG in $(aws eks list-nodegroups --cluster-name "$CLUSTER" --query 'nodegroups[]' --output text); do
  echo "$NG: $(aws eks describe-nodegroup --cluster-name "$CLUSTER" --nodegroup-name "$NG" --query 'nodegroup.scalingConfig' --output json | tr -d ' \n')"
done
echo "done. Still billing while stopped: EKS control plane, NAT gateway, load balancer, disks, Elastic IPs, WAF."
