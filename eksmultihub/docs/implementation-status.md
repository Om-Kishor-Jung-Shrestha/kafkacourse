# Implementation status — what exists, how it was checked, what is still open

Legend: **V** = verified offline in the build sandbox (kustomize build, kubeconform strict on built-in kinds, repo policy checks, `bash -n`, PyYAML parse, `tofu fmt`).
**U** = UNVERIFIED — needs a real AWS account / cluster / Jenkins / Docker daemon. Nothing here has been applied to AWS.

| Requirement | Files | Validation | Result / open items |
|---|---|---|---|
| Terraform state bootstrap | `infra/00-state-bootstrap/` | tofu fmt | V fmt · U validate/plan |
| Edge: Route 53, ACM, CloudFront, WAF, S3+OAC, EIPs, outputs | `infra/01-edge/` | tofu fmt | V fmt · U validate/plan. Two-step first apply (zone → registrar → rest) |
| EKS (3 node groups per spec, taints/labels), VPC, IRSA, EBS CSI, LBC, Kong+NLB, Dapr, Dapr dashboard, Argo CD (Helm) | `infra/02-eks/{eks,vpc,helm,iam}.tf` | tofu fmt | U. Module/chart versions from memory (decisions.md #13); Kong proxy Service name to confirm |
| Jenkins controller/agent, SonarQube EC2, SGs, roles, key pair, EIP association, ECR | `infra/02-eks/{ec2,security_groups,iam,ecr}.tf`, `userdata/*.tftpl` | tofu fmt, shell syntax by reading | U. Bootstrap scripts never executed. Key-pair spelling open |
| Terraform outputs (IPs, URLs, ssh/tunnel, password retrieval) | `infra/*/outputs.tf` | tofu fmt | U |
| Postgres, Redis, Kafka (KRaft) on infra-data, quotas, namespaces | `k8s/platform/` → `deploy/platform` | kustomize + kubeconform + policy | V (18 resources valid) |
| App: backend+Dapr sidecar, frontend, uploads PVC, PreSync migrate Job, Dapr components, Kong routes | `k8s/apps/base`, `deploy/dev`, `backend/Dockerfile` (migrate target), `frontend/Dockerfile` | same | V manifests · U runtime (Dapr injection, Prisma `db push` in-cluster, TRUST_PROXY_HOPS) |
| Observability: Prometheus, kube-state-metrics, Loki, Alloy DaemonSet, Tempo, OTel, Grafana (+dashboards), exporters, Kafka UI, RedisInsight, Adminer, Dapr dashboard, Kong ops ingresses | `k8s/observability/base`, `deploy/observability` | same | V (55 built-in resources valid, 4 CRD objects skipped) · U runtime. RedisInsight pre-config env name to confirm |
| Promtail → Alloy in the repo | `infra/alloy/config.alloy`, `docker-compose*.yml`, docs, Tempo + Grafana datasources | YAML parse | V parse · U `docker compose up` |
| Argo CD GitOps (AppProject, 3 Applications, bootstrap, set-domain, promote) | `deploy/argocd`, `scripts/argocd`, `scripts/gitops`, `scripts/ci/gitops-promote.sh` | bash -n; `set-images.sh` tested on a copy | V · U end-to-end |
| Secrets (AWS `omkafkacourse` → K8s; generated DB/Redis/Grafana/ops passwords) | `scripts/k8s/{bootstrap,sync}-secrets.sh` | bash -n | U |
| Jenkins multibranch + shared library + JCasC + plugins | `Jenkinsfile`, `groovylib/`, `jenkins/` | YAML parse | U (job-dsl trait names, plugin list) |
| SonarQube main-only | `scripts/ci/sonar-scan.sh`, `sonar-project.properties`, pipeline `when` | bash -n | U |
| E2E non-blocking (UNSTABLE) | `groovylib/vars/multihubPipeline.groovy` | — | U |
| Alertmanager + 28 Prometheus rules + Gmail email, Jenkins build mails, Jenkins metrics scrape | `k8s/observability/base/{alertmanager.yaml,config/alert-rules}`, `scripts/k8s/configure-alerting.sh`, `groovylib/vars/notifyEmail.groovy`, `jenkins/casc/jenkins.yaml` | kustomize+kubeconform; rules YAML parsed; Alertmanager config generator tested offline | V · U real email delivery, `promtool check rules`, Jenkins mailer/prometheus JCasC keys, plugin metric names |
| Container rollback | `scripts/ci/gitops-rollback.sh`, `scripts/ops/rollback.sh`, pipeline deploy stage, `progressDeadlineSeconds` | bash -n | U end-to-end (see `docs/eks/ROLLBACK.md` limits) |
| Docs | `docs/eks`, `docs/jenkins`, `docs/decisions.md`, `infra/README.md` | — | — |

Run `scripts/verify-k8s.sh` (needs kustomize + kubeconform; set `SCHEMA_DIR` for offline schemas) any time the manifests change; the pipeline runs it on every build.

- PDF guide (observability, Google auth, certificates, Headlamp, connectivity): `docs/eks/MultiHub-Observability-Identity-Connectivity-Guide.pdf` — UNVERIFIED against a live AWS account.

- PDF: `docs/eks/MultiHub-Infrastructure-Secrets-Wiring-Guide.pdf` (what Terraform builds, servers/security groups/key pair, secrets, observability and Argo CD wiring, URLs). Added egress TCP 465 on the Jenkins controller SG for Gmail SMTPS (found while writing it). UNVERIFIED against a live account.

- 02-eks: opt-in variables `jenkins_ui_open_to_world` / `sonarqube_ui_open_to_world` (UI to 0.0.0.0/0; SonarQube moves to a public subnet with its own EIP). SSH is never opened to the world. UNVERIFIED.
