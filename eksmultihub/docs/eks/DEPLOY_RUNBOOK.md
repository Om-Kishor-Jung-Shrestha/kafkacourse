# EKS deployment runbook (start here)

> First time with AWS, domains or Terraform? Read **`docs/eks/AWS_SETUP_GUIDE.md`** first (accounts, quotas, key pair, Secrets Manager, DNS delegation, verification, troubleshooting, teardown).

Everything below runs on **your machine** (AWS CLI v2, Terraform ≥ 1.6, kubectl, git, openssl, python3). Nothing in this repo has been applied to a real AWS
account yet — see `docs/implementation-status.md` for what was verified offline and what is still UNVERIFIED. Read the **cost** note at the end first.

## 0. Prerequisites
- A registered domain you control (registrar access for 1 manual step: nameservers).
- EC2 **key pair** created in the AWS console from your `.pem`. The default name in `infra/02-eks/variables.tf` is `omkishorjungshrestha`
  — **check the exact spelling** in EC2 → Key pairs (your file was called `omkihsorjungshrestha.pem`) and set `key_pair_name` accordingly. Terraform fails early if the name does not exist.
- AWS secret `omkafkacourse` (Secrets Manager, region `ap-southeast-2`): flat JSON with at least `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (+ optional SMTP_*, STRIPE_*, GOOGLE_*).
- This repository pushed to Git (GitHub etc.) as `main`.

## 1. Terraform state bucket (once)
```
cd infra/00-state-bootstrap && cp terraform.tfvars.example terraform.tfvars   # set state_bucket_name
terraform init && terraform apply
terraform output backend_hcl_edge   # paste into infra/01-edge/backend.hcl     (see backend.hcl.example)
terraform output backend_hcl_eks    # paste into infra/02-eks/backend.hcl
```

## 2. Edge layer (persistent): DNS, certificate, CloudFront, WAF, S3, 2 Elastic IPs
```
cd infra/01-edge && cp terraform.tfvars.example terraform.tfvars   # domain, bucket, ops_allowed_cidrs = [your IP/32]
terraform init -backend-config=backend.hcl
terraform apply -target=aws_route53_zone.main          # creates only the hosted zone
terraform output route53_nameservers                   # → set these 4 as CUSTOM NAMESERVERS at your registrar
terraform apply                                        # waits (≤45 min) until the certificate validates, then builds the rest
```
Outputs include the Elastic IPs, CloudFront domains and every public URL (`terraform output public_urls`).

## 3. Platform layer (disposable): VPC, EKS, Jenkins, SonarQube, ECR, Kong, Dapr, Argo CD
```
cd infra/02-eks && cp terraform.tfvars.example terraform.tfvars  # state bucket, git_repo_url, key_pair_name, your IP
terraform init -backend-config=backend.hcl && terraform plan -out tf.plan && terraform apply tf.plan   # ~20–30 min
terraform output          # ← IPs, URLs, ssh/tunnel commands, how to read generated passwords, next steps
```
If the last step (`origin.<domain>` DNS record) complains that the NLB has no hostname yet, wait a minute and `terraform apply` again.

## 4. Hand the cluster to Argo CD
```
aws eks update-kubeconfig --region ap-southeast-2 --name multihub-eks
DOMAIN_NAME=example.com JENKINS_PRIVATE_IP=<terraform output jenkins_private_ip> ECR_REGISTRY=<terraform output ecr_registry> GIT_REPO_URL=https://github.com/you/eksmultihub.git scripts/argocd/set-domain.sh
git add -A && git commit -m "Configure environment" && git push origin main
# private repo?  GIT_REPO_URL=… GIT_USERNAME=… GIT_TOKEN=… scripts/argocd/add-repo-credential.sh
scripts/argocd/bootstrap.sh                 # platform → secrets → observability → app Applications
AWS_REGION=ap-southeast-2 scripts/k8s/sync-secrets.sh   # AWS secret omkafkacourse → Secret multihub-backend-env
scripts/k8s/show-ops-credentials.sh         # logins for every UI
GMAIL_USER=you@gmail.com ALERT_EMAIL_TO=you@gmail.com scripts/k8s/configure-alerting.sh --test   # e-mail alerting (Gmail app password)
```

## 5. Jenkins builds and deploys the app
Open the Jenkins URL from `terraform output jenkins_controller` (login `admin`, password via the SSM command in the output). If your repo is private, store the Git
token first (`docs/jenkins/README.md`). The multibranch job `multihub` scans the repo; the first `main` build tests, scans, pushes images to ECR, waits for your **Deploy** click, writes the
digests to branch `gitops/dev`, and Argo CD rolls them out. Open `https://app.<domain>`.

## 5b. Build e-mails
`scripts/jenkins/put-mail-credentials.sh` (see `docs/jenkins/README.md`). Rollback strategy: `docs/eks/ROLLBACK.md`.

## 6. Open the dashboards (browser)
See `docs/eks/OBSERVABILITY.md` — Grafana, Prometheus, Loki (in Grafana), Tempo, Kafka UI, RedisInsight, Adminer (Postgres), Alloy, Dapr dashboard, Argo CD, each at `https://<tool>.ops.<domain>`.
No public IP? `scripts/k8s/port-forward-ops.sh` opens them all on localhost.

## Teardown
`cd infra/02-eks && terraform destroy` (Layer 2 only; Layer 1 EIPs, zone, certificate, S3 survive). Destroy Layer 1 only for a full teardown, after layer 2. EBS volumes
created by the cluster's PVCs (Postgres, Kafka, Prometheus…) are deleted when their PVCs are; the Jenkins home and SonarQube data volumes are deleted with layer 2.

## Cost (ap-southeast-2, rough, verify on the AWS pricing pages)
EKS control plane, 3 worker nodes, NAT gateway, NLB, 3 EC2 hosts, ~170 GiB of EBS, 2 public IPv4 addresses (charged even when idle), CloudFront/WAF (small at lab traffic). Destroy layer 2 when you stop practising.
