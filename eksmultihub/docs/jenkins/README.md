# Jenkins CI/CD (multibranch pipeline + shared library)

- **Controller** `t3.small` (0 executors, JENKINS_HOME on its own EBS volume) — **Agent** `c7i-flex.large` (label `docker-agent`, Docker, AWS CLI, kubectl, Helm, Trivy, SonarScanner, kustomize, kubeconform; 4 GiB swap) — **SonarQube** `c7i-flex.large` (private, Docker Compose, PostgreSQL, data on EBS).
- Configuration is code: `jenkins/plugins.txt`, `jenkins/casc/jenkins.yaml` (JCasC, includes the multibranch job and the shared library), `Jenkinsfile` (3 lines) → `groovylib/vars/multihubPipeline.groovy` → `scripts/ci/*.sh`.
- Controller → agent connection: SSH over private addresses. The key pair is generated on the controller at boot; the public half is published in SSM and fetched by the agent (no key in Terraform).
- AWS access: instance roles only. Branches `gitops/*` are excluded from scanning (the pipeline's own deploy commits cannot trigger builds).

## Stages
| Stage | Branches | Notes |
|---|---|---|
| Preflight, Static checks (kustomize+kubeconform+policy, Trivy secrets/deps), Tests (`test.sh fast`), Quality | all | |
| SonarQube analysis + quality gate | **exactly `main`** | token read from SSM at run time; `sonar.qualitygate.wait=true` fails the build on a red gate |
| E2E (Playwright, `test.sh e2e`) | all | **failure ⇒ build UNSTABLE, pipeline continues** (user policy); to make it blocking change `buildResult` to `'FAILURE'` in `multihubPipeline.groovy` |
| Build + Trivy image scan, Push to ECR (immutable tag = commit SHA; digests recorded) | main | |
| Approve (manual `input`, 60 min) → sync secrets → promote digests to `gitops/dev` → wait for Argo CD rollout → smoke test | main | |

## One-time setup after Terraform
1. Admin password: `terraform output retrieve_generated_passwords`. Login `admin`.
2. **Private repository**: store the Git login in SSM, then on the controller run `sudo /usr/local/sbin/refresh-git-credentials && sudo systemctl restart jenkins`:
   `aws ssm put-parameter --name /multihub/ci/git-username --type String --value <user>` and `--name /multihub/ci/git-token --type SecureString --value <token>`
   (token needs read **and** write on the repo: the pipeline pushes `gitops/dev`). Public repo: nothing to do.
3. SonarQube UI via tunnel: `terraform output sonarqube` (the CI token was generated at boot and published to SSM; nothing to copy).
4. In Jenkins: *MultiHub → Scan Multibranch Pipeline Now*.

## E-mail notifications and metrics
- The pipeline emails (`groovylib/vars/notifyEmail.groovy`): **FAILED** (all branches; says if the previous release was auto-restored), **UNSTABLE** (E2E failures), **BACK TO NORMAL**, and **SUCCESS — deployed** (main).
- Setup: create a Gmail *App password*, then on your machine `GMAIL_USER=… GMAIL_APP_PASSWORD=… ALERT_EMAIL_TO=… AWS_REGION=ap-southeast-2 scripts/jenkins/put-mail-credentials.sh`;
  on the controller `sudo /usr/local/sbin/refresh-git-credentials && sudo systemctl restart jenkins`. Without it builds simply log "e-mail skipped".
- Jenkins exposes metrics at `/prometheus` (plugin); Prometheus in EKS scrapes the controller's private IP, and Alertmanager emails on failed/unstable/slow builds and failure spikes (`docs/eks/OBSERVABILITY.md`).
- Rollback of a failed deploy is automatic: `docs/eks/ROLLBACK.md`.

## Troubleshooting
Bootstrap logs: `/var/log/multihub-bootstrap.log` on each host. Plugin resolution problems: run the JCasC reload after fixing `jenkins.yaml` (Manage Jenkins → Configuration as Code).

## Jenkins environment setup

Credentials, ECR/Docker login, pipeline project creation, SonarQube project and the optional open-to-internet switches (`jenkins_ui_open_to_world`, `sonarqube_ui_open_to_world`) are described in `docs/eks/MultiHub-Infrastructure-Secrets-Wiring-Guide.pdf`, section 6.
