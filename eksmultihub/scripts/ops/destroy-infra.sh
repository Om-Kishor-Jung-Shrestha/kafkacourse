#!/usr/bin/env bash
# Safe teardown of the Terraform layers, in reverse order of creation:
#   02-eks (only if it was used)  ->  01-edge  ->  00-state-bootstrap (state bucket emptied first).
# Layer 00 holds the state of the others, so it must go last. It is protected on purpose (prevent_destroy, versioned
# bucket): this script empties the bucket and flips prevent_destroy in a COPY it restores afterwards.
#
#   scripts/ops/destroy-infra.sh          all layers
#   scripts/ops/destroy-infra.sh eks      only 02-eks
#   scripts/ops/destroy-infra.sh edge     only 01-edge (keeps the state bucket)
#   scripts/ops/destroy-infra.sh bootstrap  only 00 (01/02 must already be destroyed)
# Needs AWS credentials (AWS_PROFILE or default), terraform, jq. Terraform asks for its own "yes" on every layer.
# UNVERIFIED: written without access to an AWS account; read the plan Terraform prints before typing yes.
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT="$(pwd)"
SCOPE="${1:-all}"
case "$SCOPE" in all|eks|edge|bootstrap) ;; *) echo "usage: $0 [all|eks|edge|bootstrap]" >&2; exit 2 ;; esac
for c in aws terraform jq; do command -v "$c" >/dev/null || { echo "missing tool: $c" >&2; exit 1; }; done

echo "AWS identity (check that this is the right account):"
aws sts get-caller-identity --query '[Account,Arn]' --output text
echo
echo "Scope: $SCOPE. This permanently deletes AWS resources (DNS zone, certificate, CloudFront, WAF, IPs, buckets, state)."
read -rp "Type DESTROY to continue: " ans
[ "$ans" = "DESTROY" ] || { echo "Cancelled."; exit 1; }

tfvar() { # tfvar <file> <name>  -> value of a simple  name = "value"  line
  awk -F'"' -v n="$2" '$0 ~ "^"n"[ \t]*=" {print $2; exit}' "$1" 2>/dev/null || true
}

destroy_backend_layer() { # destroy_backend_layer <dir> <label>
  local dir="$ROOT/infra/$1" label="$2"
  [ -d "$dir" ] || { echo "== $label: folder missing, skipped"; return 0; }
  cd "$dir"
  if [ ! -f backend.hcl ]; then echo "== $label: no backend.hcl (never initialised), skipped"; cd "$ROOT"; return 0; fi
  echo "== $label: initialising"
  terraform init -input=false -backend-config=backend.hcl >/dev/null
  local n; n="$(terraform state list 2>/dev/null | wc -l | tr -d ' ')"
  if [ "$n" = "0" ]; then echo "== $label: state is empty, nothing to destroy"; cd "$ROOT"; return 0; fi
  echo "== $label: $n resources in state"

  if [ "$1" = "01-edge" ]; then
    local b cnt; b="$(tfvar terraform.tfvars assets_bucket_name)"
    if [ -n "$b" ]; then
      cnt="$(aws s3api list-object-versions --bucket "$b" --max-items 1 --query 'length(Versions || `[]`)' --output text 2>/dev/null || echo 0)"
      if [ "${cnt:-0}" != "0" ]; then
        echo "The assets bucket $b contains uploaded files. Destroying deletes them for good."
        read -rp "Type DELETE-ASSETS to allow that (anything else cancels): " a2
        [ "$a2" = "DELETE-ASSETS" ] || { echo "Cancelled."; exit 1; }
        terraform apply -auto-approve -input=false -target=aws_s3_bucket.assets -var assets_force_destroy=true
      fi
    fi
  fi
  terraform destroy -var-file=terraform.tfvars
  echo "== $label: remaining in state: $(terraform state list 2>/dev/null | wc -l | tr -d ' ')"
  cd "$ROOT"
}

destroy_bootstrap() {
  local dir="$ROOT/infra/00-state-bootstrap"
  cd "$dir"
  terraform init -input=false >/dev/null
  local bucket; bucket="$(terraform output -raw state_bucket 2>/dev/null || true)"
  [ -n "$bucket" ] || { echo "== 00: no state bucket in state, nothing to destroy"; cd "$ROOT"; return 0; }
  for l in 01-edge 02-eks; do
    if [ -f "$ROOT/infra/$l/backend.hcl" ] && [ -d "$ROOT/infra/$l/.terraform" ]; then
      left="$(cd "$ROOT/infra/$l" && terraform state list 2>/dev/null | wc -l | tr -d ' ')"
      [ "$left" = "0" ] || { echo "Layer $l still has $left resources. Destroy it first." >&2; exit 1; }
    fi
  done
  echo "== 00: emptying every version and delete marker in s3://$bucket (this is the saved Terraform state)"
  read -rp "Type DELETE-STATE to continue: " a3
  [ "$a3" = "DELETE-STATE" ] || { echo "Cancelled."; exit 1; }
  aws s3api list-object-versions --bucket "$bucket" --output json \
    | jq -r '((.Versions // [])[], (.DeleteMarkers // [])[]) | [.Key, .VersionId] | @tsv' \
    | while IFS=$'\t' read -r k v; do aws s3api delete-object --bucket "$bucket" --key "$k" --version-id "$v" >/dev/null; done
  cp main.tf main.tf.keep
  trap 'mv -f "$ROOT/infra/00-state-bootstrap/main.tf.keep" "$ROOT/infra/00-state-bootstrap/main.tf" 2>/dev/null || true' EXIT
  sed -i 's/prevent_destroy = true/prevent_destroy = false/' main.tf
  terraform destroy -var-file=terraform.tfvars
  mv -f main.tf.keep main.tf; trap - EXIT
  echo "== 00: destroyed. Local state file terraform.tfstate in this folder can now be deleted."
  cd "$ROOT"
}

if [ "$SCOPE" = "all" ] || [ "$SCOPE" = "eks" ]; then destroy_backend_layer 02-eks "02-eks"; fi
if [ "$SCOPE" = "all" ] || [ "$SCOPE" = "edge" ]; then destroy_backend_layer 01-edge "01-edge"; fi
if [ "$SCOPE" = "all" ] || [ "$SCOPE" = "bootstrap" ]; then destroy_bootstrap; fi
echo
echo "Check that nothing is left:"
cat <<'CHK'
  aws route53 list-hosted-zones --query 'HostedZones[].Name'
  aws acm list-certificates --region us-east-1 --query 'CertificateSummaryList[].DomainName'
  aws ec2 describe-addresses --query 'Addresses[].PublicIp'
  aws cloudfront list-distributions --query 'DistributionList.Items[].DomainName'
  aws s3 ls | grep multihub
  aws dynamodb list-tables --query 'TableNames'
CHK
echo "If you create the zone again, its name servers change: update the registrar and never keep old ones."
