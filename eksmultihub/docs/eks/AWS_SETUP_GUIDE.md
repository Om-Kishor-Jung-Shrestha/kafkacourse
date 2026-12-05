# Complete AWS setup guide (from an empty account to a running platform)

Follow top to bottom. Every command is run **on your own computer**. Region used everywhere: **ap-southeast-2 (Sydney)**; CloudFront certificates and WAF use us-east-1 automatically (Terraform handles it).
Nothing in this repo has been applied to AWS by the author — treat the first run as a supervised dry run and read each `terraform plan` before applying.

---
## Part 1 — Accounts and tools

### 1.1 AWS account and a safe way to log in
1. Create/sign in to an AWS account. Turn on **MFA** for the root user, then stop using root.
2. Create an operator identity for Terraform. Lab-simple option: IAM user `terraform-operator` with the managed policy **AdministratorAccess** (this stack creates VPC, EKS, IAM roles, CloudFront, WAF, Route 53, ACM, S3, ECR, EC2, SSM — a narrow policy is long and fragile). Better: IAM Identity Center (SSO) with an admin permission set. Enable MFA on it.
3. Create an access key for that user (IAM → Users → Security credentials → *Create access key* → CLI) **only if you use a user**, and keep it out of Git. Delete it when you are done with the lab.

### 1.2 Install tools
| Tool | Version | Check |
|---|---|---|
| AWS CLI v2 | latest | `aws --version` |
| Terraform | ≥ 1.6 (< 2.0) | `terraform version` |
| kubectl | within ±1 of the cluster (1.35) | `kubectl version --client` |
| Git, openssl, python3 | any recent | `git --version` |
| ssh client | any | `ssh -V` |

### 1.3 Configure the CLI
```
aws configure --profile multihub        # access key, secret, region ap-southeast-2, output json
export AWS_PROFILE=multihub             # (PowerShell: $env:AWS_PROFILE="multihub")
aws sts get-caller-identity             # must print YOUR account id
```
SSO users: `aws configure sso`, then `aws sso login --profile multihub`.
**Terraform's Helm/Kubernetes providers call the AWS CLI** (`aws eks get-token`), so the CLI must be on PATH and logged in when you run Terraform.

### 1.4 Check service quotas (new accounts often have low limits)
This stack runs **12 vCPUs of On-Demand Standard instances** (3 EKS nodes × 2 + 3 EC2 hosts × 2) and 2 Elastic IPs.
```
aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A --region ap-southeast-2 --query Quota.Value
```
Needs ≥ 12 (this is "Running On-Demand Standard (A, C, D, H, I, M, R, T, Z) instances"). If lower: Service Quotas console → request an increase (can take hours/days). Also confirm the instance types exist in your AZs:
```
aws ec2 describe-instance-type-offerings --region ap-southeast-2 --location-type availability-zone \
  --filters Name=instance-type,Values=t3.small,c7i-flex.large,m7i-flex.large --query 'InstanceTypeOfferings[].[InstanceType,Location]' --output table
```
Every type should appear in at least two AZs. If one is missing, pick the AZs explicitly with `azs = ["ap-southeast-2a","ap-southeast-2b"]` in `infra/02-eks/terraform.tfvars`.

### 1.5 EC2 key pair (used for ALL EC2 instances)
Key pairs are **regional**: it must exist in **ap-southeast-2**.
- Console → EC2 → *Network & Security → Key Pairs*. Note the **exact name** (yours: the file is `omkihsorjungshrestha.pem`; the default in this repo is `omkishorjungshrestha` — they differ by letters, so copy the real name from the console into `key_pair_name`).
- Only have the `.pem` and no key pair in AWS? Import its public half under the name you want:
  ```
  chmod 400 omkihsorjungshrestha.pem
  ssh-keygen -y -f omkihsorjungshrestha.pem > /tmp/key.pub
  aws ec2 import-key-pair --region ap-southeast-2 --key-name omkihsorjungshrestha --public-key-material fileb:///tmp/key.pub
  ```
- Never commit the `.pem` (it is in `.gitignore`).
- Use it later: `ssh -i omkihsorjungshrestha.pem ubuntu@<ip from terraform output>`.

### 1.6 Application secret in AWS Secrets Manager (name `omkafkacourse`)
A flat JSON object. Minimum (real random values, not the dev ones):
```
cat > /tmp/secret.json <<JSON
{
  "JWT_ACCESS_SECRET":  "$(openssl rand -hex 32)",
  "JWT_REFRESH_SECRET": "$(openssl rand -hex 32)"
}
JSON
aws secretsmanager create-secret --region ap-southeast-2 --name omkafkacourse --secret-string file:///tmp/secret.json
shred -u /tmp/secret.json
```
Optional keys you can add later (`aws secretsmanager put-secret-value …`): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. `DATABASE_URL`, `DIRECT_DATABASE_URL`, `REDIS_URL` are derived automatically from the in-cluster passwords.

### 1.7 Gmail app password (for alerts and build e-mails)
Google Account → Security → turn on **2-Step Verification** → *App passwords* → create one named "multihub" → copy the 16 characters. Used in `docs/eks/OBSERVABILITY.md` and `docs/jenkins/README.md`.

### 1.8 Git repository
Push this project to GitHub/GitLab as branch `main`. Note the HTTPS URL (`https://github.com/<you>/eksmultihub.git`). Private repo: create a fine-grained token with **read and write Contents** (the pipeline pushes the `gitops/dev` branch).

---
## Part 2 — Your domain and DNS (the part most people get stuck on)

You need a domain you control. The platform will serve `app.<domain>`, `api.<domain>`, `cdn.<domain>`, `*.ops.<domain>` (dashboards) and `origin.<domain>` (internal). Terraform creates a Route 53 **hosted zone** for the apex and all records inside it; the only manual step is telling the world that Route 53 is the authority.

### 2.1 Choose where the domain is registered
**A. Registered somewhere else** (GoDaddy, Namecheap, Google/Squarespace …) — normal case: after Terraform creates the zone you copy 4 **nameservers** into the registrar (step 2.3).
**B. Registered in Route 53** (Route 53 → Registered domains): AWS auto-creates a *second*, empty hosted zone and points the domain at it. Terraform creates its own zone, so after the edge apply you must point the domain at the **Terraform zone's** nameservers: Registered domains → your domain → *Add or edit name servers* → paste the 4 values from `terraform output route53_nameservers`. Afterwards delete the unused auto-created zone (it costs $0.50/month).
**C. A subdomain of a domain you own elsewhere** (e.g. `lab.example.com`): set `domain_name = "lab.example.com"` and at the parent's DNS create 4 `NS` records for `lab` pointing to the zone's nameservers. (Do not use a domain you do not control — certificate validation would never finish.)

### 2.2 What Terraform creates for DNS (layer `infra/01-edge`, then `infra/02-eks`)
| Record | Type | Points to | Created by |
|---|---|---|---|
| zone `<domain>` | hosted zone | — | 01-edge |
| `_xxxx.<domain>` (certificate validation) | CNAME | ACM | 01-edge |
| `app.`, `api.` | A + AAAA alias | CloudFront "web" distribution | 01-edge |
| `*.ops.` | A alias | CloudFront "ops" distribution | 01-edge |
| `cdn.` | A + AAAA alias | CloudFront "cdn" distribution (private S3) | 01-edge |
| `origin.` | CNAME (TTL 60) | Kong network load balancer | **02-eks** (removed when layer 2 is destroyed) |

TLS: one ACM certificate (us-east-1) for `<domain>`, `*.<domain>` and `*.ops.<domain>`, validated by DNS automatically. CloudFront terminates HTTPS; CloudFront → load balancer is plain HTTP (see `docs/decisions.md` #3).

### 2.3 Delegation procedure (exact order)
```
cd infra/01-edge
terraform init -backend-config=backend.hcl
terraform apply -target=aws_route53_zone.main     # creates ONLY the zone (type yes)
terraform output route53_nameservers              # 4 names like ns-123.awsdns-45.org
```
1. At your registrar open the domain's **Nameservers / DNS** settings, choose **Custom nameservers**, and enter the 4 values **without the trailing dot** (remove the registrar's defaults). Save.
2. Check propagation (minutes to a few hours; usually < 30 min):
   ```
   dig NS example.com +short            # must list the awsdns servers (nslookup -type=NS example.com on Windows)
   ```
   Also try https://dnschecker.org. Registries sometimes cache old NS for up to 48 h.
3. Only when `dig` shows the AWS servers, run the full apply (it waits up to 45 minutes for the certificate):
   ```
   terraform apply
   ```
   Cert stuck "Pending validation"? The NS change has not propagated, or the registrar still has an old DNSSEC DS record from a previous DNS provider (remove it before delegating). This stack signs its own zone: see "DNSSEC" below.

### 2.4 After layer 2: verify
```
dig +short origin.example.com                   # → xxxxx.elb.ap-southeast-2.amazonaws.com
dig +short app.example.com                      # → CloudFront IPs
curl -I https://app.example.com                 # 200/30x once the app is deployed; 502/504 = Kong/app not ready yet
aws acm list-certificates --region us-east-1 --query 'CertificateSummaryList[].[DomainName,Status]' --output table   # ISSUED
```
CloudFront changes take 5–15 minutes to deploy ("Deploying" in the console).

---
## Part 3 — Run Terraform (3 layers)

Layer 0 — state bucket (once):
```
cd infra/00-state-bootstrap
cp terraform.tfvars.example terraform.tfvars      # state_bucket_name = "multihub-tfstate-<your-account-id>"
terraform init && terraform apply
terraform output backend_hcl_edge                 # copy into infra/01-edge/backend.hcl
terraform output backend_hcl_eks                  # copy into infra/02-eks/backend.hcl
```
Layer 1 — edge: first do 2.3 above, then fill `infra/01-edge/terraform.tfvars` (`domain_name`, unique `assets_bucket_name`, `ops_allowed_cidrs = ["<your public IP>/32"]` — find it with `curl https://checkip.amazonaws.com`) and apply. Record the outputs (Elastic IPs, nameservers, URLs).
Layer 2 — platform: copy `terraform.tfvars.example`, set `edge_state_bucket`, `git_repo_url`, `key_pair_name`, `allowed_ssh_cidrs` (your IP/32), then
```
cd infra/02-eks
terraform init -backend-config=backend.hcl
terraform validate && terraform plan -out tf.plan      # READ the plan: ~120 resources
terraform apply tf.plan                                # 20–30 minutes (EKS control plane ≈ 10 min)
terraform output                                       # IPs, URLs, ssh/tunnel commands, next steps
```
Before the first `plan`, confirm the pinned chart/image versions still exist (decisions.md #13):
```
helm repo add eks https://aws.github.io/eks-charts && helm repo add kong https://charts.konghq.com && helm repo add dapr https://dapr.github.io/helm-charts/ && helm repo add argo https://argoproj.github.io/argo-helm && helm repo update
helm search repo eks/aws-load-balancer-controller --versions | head -3
helm search repo kong/ingress --versions | head -3
helm search repo dapr/dapr --versions | head -3 ; helm search repo dapr/dapr-dashboard --versions | head -3
helm search repo argo/argo-cd --versions | head -3
aws eks describe-cluster-versions --region ap-southeast-2 --query 'clusterVersions[].[clusterVersion,status]' --output table   # is 1.35 offered?
```
Adjust `*_chart_version` / `kubernetes_version` in `terraform.tfvars` if needed. `terraform validate` is the first real syntax check this code has had — fix anything it reports before planning.

Then continue at step 4 of `docs/eks/DEPLOY_RUNBOOK.md` (Argo CD bootstrap, secrets, Jenkins, dashboards).

---
## Part 4 — Troubleshooting
| Symptom | Likely cause / fix |
|---|---|
| `key pair 'x' does not exist` | wrong spelling or wrong region — fix `key_pair_name` (1.5) |
| `VcpuLimitExceeded` / `InsufficientInstanceCapacity` | quota (1.4) or AZ capacity: request quota, or set `azs` to other zones |
| Certificate pending forever | NS not delegated yet / old DS record at registrar / delegation (2.3, DNSSEC section) |
| `Error: Kubernetes cluster unreachable` during apply | AWS CLI missing/not logged in; or your IP not in `eks_public_access_cidrs` (it defaults to `allowed_ssh_cidrs`) |
| NLB hostname empty / `precondition` error on `origin` record | wait 1–2 min, re-run `terraform apply`; confirm the Service name: `kubectl -n kong get svc` → `kong_proxy_service_name` |
| `502`/`504` on app.<domain> | Kong or pods not ready: `kubectl -n multihub-dev get pods`, `kubectl -n kong get pods`; `origin.` DNS must resolve |
| `403` on `*.ops.<domain>` | your public IP changed → update `ops_allowed_cidrs` (edge layer) and apply |
| Argo CD app `Unknown`/`ComparisonError` | `set-domain.sh` values not pushed, private repo without credentials (`scripts/argocd/add-repo-credential.sh`), or branch `gitops/dev` not created yet (first Jenkins deploy) |
| Pods `Pending` | node capacity (`kubectl describe pod`, `kubectl top nodes`) — report the numbers before resizing |
| Jenkins UI not reachable | your IP not in `jenkins_ui_allowed_cidrs`/`allowed_ssh_cidrs`; host still bootstrapping (`ssh … tail -f /var/log/multihub-bootstrap.log`) |

## Part 5 — Cost control and teardown
- Rough monthly cost while running (Sydney, verify on the pricing pages): EKS control plane ≈ $73; nodes (1× m7i-flex.large + 2× c7i-flex.large); 3 EC2 hosts; NAT gateway ≈ $45 + data; NLB; ~170 GiB EBS; 2 idle-or-not public IPv4 addresses; CloudFront/WAF small. **Destroy layer 2 when you stop** (`cd infra/02-eks && terraform destroy` — read the plan; it must not list layer-1 resources).
- Layer 1 (zone, certificate, CloudFront, S3, EIPs) is cheap but not free (zone $0.50/mo, 2 public IPv4 ≈ $7/mo, WAF ACLs ≈ $10/mo). Full teardown order: layer 2 → layer 1 (set `assets_force_destroy = true` first if the bucket has objects) → layer 0 (remove `prevent_destroy` on the state bucket manually; this deletes your Terraform history).
- Orphans to check after destroy: EBS volumes/snapshots, load balancers, ENIs, CloudWatch log groups (EKS), ECR images (`ecr_force_delete = true` removes them).
- Set an AWS Budget alert (Billing → Budgets) before the first apply.


## DNSSEC (enabled by default, `enable_dnssec = true` in `infra/01-edge`)

`terraform apply` in `infra/01-edge` creates an ECC_NIST_P256 KMS key in us-east-1 (about $1/month), a key-signing key and turns on DNSSEC signing for the Route 53 zone. Signing alone enforces nothing: validation starts only when the **DS record** exists in the parent zone.

Order (do not reorder; a DS record published too early or left behind makes validating resolvers return SERVFAIL for the whole domain):

1. `terraform apply` in `infra/01-edge`.
2. Delegate to AWS (the four zone name servers as the domain's name servers at the registrar) and wait until `dig NS <domain> +short` shows the AWS servers and the ACM certificate is Issued.
3. `terraform output dnssec_ds_fields` (key tag, algorithm 13, digest type 2, digest) or `terraform output dnssec_ds_record`, and add it as a DS record at the **parent**: the registrar's DNSSEC page (whole domain delegated) (if the registry or registrar does not support DS records, skip this step: the zone stays signed but unenforced, which is harmless).
4. Verify: `dig +dnssec A app.<domain>` shows the `ad` flag from a validating resolver (`@1.1.1.1`), or use https://dnsviz.net.

Removing it: delete the DS record at the registrar first, wait for its TTL (typically 1 to 24 hours), and only then set `enable_dnssec = false`.
UNVERIFIED: not applied to a real account; provider schema attribute names (`ds_record`, `key_tag`, `digest_value`) to be confirmed by `terraform validate`.

## Teardown

`scripts/ops/destroy-infra.sh` destroys 02-eks, 01-edge and finally 00-state-bootstrap (typed confirmations; empties the protected state bucket). See PDF section 8.7. UNVERIFIED.
