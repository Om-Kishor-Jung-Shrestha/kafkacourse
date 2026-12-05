# infra/ — Terraform (3 layers)

| Layer | Folder | State | Lifetime |
|---|---|---|---|
| 0 | `00-state-bootstrap` | local file (tiny) | permanent — S3 bucket + DynamoDB lock for the others |
| 1 | `01-edge` | S3 backend | persistent — Route 53 zone, ACM (us-east-1), CloudFront (web, ops, cdn), WAF, private S3 + OAC, 2 Elastic IPs |
| 2 | `02-eks` | S3 backend | disposable — VPC, EKS (infra-data ×1, application ×2), Kong+NLB, Dapr (+dashboard), Argo CD, ECR, Jenkins controller + agent, SonarQube, `origin.<domain>` record |

Step-by-step: `docs/eks/DEPLOY_RUNBOOK.md`. Validate formatting offline: `tofu fmt -check -recursive infra` (or `terraform fmt`).
`terraform validate`/`plan` could NOT be run while building this (no provider registry access) — run them first; fix anything they report.
Required tools on the machine running Terraform: AWS CLI v2 (used by the helm/kubernetes providers for `aws eks get-token`).
Never commit `terraform.tfvars`, `backend.hcl`, state files or `.pem` files (already in `.gitignore`).
