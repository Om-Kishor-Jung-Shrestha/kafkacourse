# Servers: specs and things to do

Three EC2 servers, all built by `infra/02-eks`. They share the same pattern: Ubuntu 24.04 LTS, encrypted gp3 disks, IMDSv2 only, an IAM instance role (no static AWS keys), the **same EC2 key pair** (`key_pair_name`, default `omkishorjungshrestha`; must already exist in the console, same region), and every password generated at first boot and stored in SSM.
Values are the defaults from `infra/02-eks/variables.tf`. UNVERIFIED: nothing has been applied to AWS yet.

| | Jenkins controller | Jenkins agent | SonarQube |
|---|---|---|---|
| Role | UI, job config (JCasC), mail | runs every build | code analysis |
| Instance type | t3.small (2 vCPU, 2 GiB) | c7i-flex.large (2 vCPU, 4 GiB) | c7i-flex.large (2 vCPU, 4 GiB) |
| OS image | Ubuntu 24.04 LTS (amd64) | same | same |
| Root disk | 30 GiB gp3 | 50 GiB gp3 (+ 4 GiB swap file) | 20 GiB gp3 |
| Data disk | 20 GiB gp3 at `/var/lib/jenkins` | none | 30 GiB gp3 at `/opt/sonarqube` |
| Subnet / address | public, Elastic IP from layer 01 | public, Elastic IP from layer 01 | private; public + own Elastic IP only if `sonarqube_ui_open_to_world = true` |
| Open ports | 22 (your CIDRs), 8080 (your CIDRs, or everyone if `jenkins_ui_open_to_world = true`), 8080 from EKS nodes (Prometheus) | 22 (your CIDRs + controller) | 9000 from the agent (+ everyone if `sonarqube_ui_open_to_world = true`); **no SSH** |
| Outbound | 80, 443, DNS, 465 (Gmail) | 80, 443, DNS, 9000 to SonarQube | 80, 443, DNS |
| Software | Jenkins LTS, OpenJDK 21, plugins, Configuration as Code | Docker CE + buildx + compose, Trivy, AWS CLI v2, kubectl, helm, kustomize, kubeconform, sonar-scanner, OpenJDK 21, Node.js, git, jq, make, Python | Docker Compose: SonarQube 26.1 Community + PostgreSQL 16 |
| IAM role | SSM, write `/multihub/jenkins/*` | SSM, ECR push/pull, EKS describe, read secret `omkafkacourse`, read `/multihub/*`, assets bucket | SSM, write `/multihub/sonarqube/*` |
| Boot script | `userdata/controller.sh.tftpl` | `userdata/agent.sh.tftpl` | `userdata/sonarqube.sh.tftpl` |

Get addresses: `terraform -chdir=infra/02-eks output`.

---

## 1. Jenkins controller

**Do once**
1. Wait 5 to 15 minutes after `terraform apply`. Check: `sudo cloud-init status --long` and `sudo tail -n 80 /var/log/cloud-init-output.log` (SSH or SSM).
2. Get the admin password: `aws ssm get-parameter --region ap-southeast-2 --with-decryption --name /multihub/jenkins/admin-password --query Parameter.Value --output text`.
3. Open `http://<controller_ip>:8080`, user `admin`.
4. Put the Git token in SSM (`/multihub/ci/git-username`, `/multihub/ci/git-token`) and the Gmail app password (`scripts/jenkins/put-mail-credentials.sh`).
5. Load them: `sudo /usr/local/sbin/refresh-git-credentials && sudo systemctl restart jenkins`.
6. Manage Jenkins, Nodes: `docker-agent` must be online.
7. Open the `multihub` project, click **Scan Multibranch Pipeline Now**.

**Check:** `systemctl status jenkins`; `curl -s http://localhost:8080/prometheus | head` (metrics); Prometheus target `jenkins` is UP.
**Restart / logs:** `sudo systemctl restart jenkins`; `sudo journalctl -u jenkins -n 100`.
**Open point:** the web page is plain HTTP; turn `jenkins_ui_open_to_world` off when not needed.

## 2. Jenkins agent

**Do once**
1. Nothing is entered by hand: the controller launches it over SSH on private addresses with a key it generated.
2. Check the tools: `sudo -iu jenkins bash -lc 'docker ps; aws sts get-caller-identity; kubectl version --client; trivy --version; sonar-scanner --version; node --version'`.
3. Check cluster access (after layer 02 finished): `sudo -iu jenkins aws eks update-kubeconfig --region ap-southeast-2 --name multihub-eks && sudo -iu jenkins kubectl get nodes`.
4. Optional, only if builds fail with `toomanyrequests`: `sudo -iu jenkins docker login -u <dockerhub user>` (token at the prompt).

**Docker / ECR:** no password is stored. The pipeline runs `scripts/ci/ecr-login.sh` with the instance role.
**Disk full?** `docker system prune -af` (as `jenkins`); the 50 GiB root disk holds the build cache.
**Security:** user `jenkins` is in the `docker` group (root-equivalent); use this host for builds only.

## 3. SonarQube

**Do once**
1. Wait until the boot script finished (`sudo tail -n 50 /var/log/cloud-init-output.log`, through SSM; there is no SSH).
2. Get the admin password: `aws ssm get-parameter --region ap-southeast-2 --with-decryption --name /multihub/sonarqube/admin-password --query Parameter.Value --output text`.
3. Open the UI: `terraform output sonarqube` shows the address. Closed mode (default): `ssh -i <key>.pem -N -L 9000:<sonarqube_private_ip>:9000 ubuntu@<agent_ip>` then `http://localhost:9000`.
4. Log in as `admin`. The project `multihub` (key from `sonar-project.properties`) is created by the first analysis of branch `main`; or create it by hand: Projects, Create project, Manually, key `multihub`, main branch `main`.
5. The analysis token `jenkins-ci` already exists in SSM (`/multihub/sonarqube/token`). The pipeline reads it; nothing to paste.

**Check:** `curl -s http://localhost:9000/api/system/status` on the host returns `"status":"UP"`.
**Containers:** `sudo docker compose -f /opt/sonarqube/docker-compose.yml ps`; service `sonarqube-compose`.
**Shell without SSH:** `aws ssm start-session --region ap-southeast-2 --target <instance-id>`.

---

## Use the latest zip and keep your existing state

What is stored **in AWS** and survives deleting your old folder: the Terraform state of layers 01 and 02 (S3 bucket `multihub-tfstate-<account id>` and its lock table), the DNS zone, certificate and everything else already created.
What exists **only in your old folder** and must be kept: `infra/01-edge/terraform.tfvars`, `infra/01-edge/backend.hcl`, and later `infra/02-eks/terraform.tfvars` and `backend.hcl`. Also `infra/00-state-bootstrap/terraform.tfvars` (and its `terraform.tfstate`, if you still have it; not needed, the bucket already exists).

1. **Back up the private files** from the OLD folder, then check they are not empty:
   ```bash
   OLD=~/Desktop/omfolders/claudecoded/omshrestha40gmail/excali/eksmultihub
   mkdir -p ~/tf-keep/01-edge ~/tf-keep/02-eks ~/tf-keep/00
   cp -p $OLD/infra/01-edge/terraform.tfvars $OLD/infra/01-edge/backend.hcl ~/tf-keep/01-edge/
   cp -p $OLD/infra/02-eks/terraform.tfvars $OLD/infra/02-eks/backend.hcl ~/tf-keep/02-eks/ 2>/dev/null || true
   cp -p $OLD/infra/00-state-bootstrap/terraform.tf* ~/tf-keep/00/ 2>/dev/null || true
   ls -la ~/tf-keep/*
   ```
   If a Terraform apply of layer 01 is still running in a terminal, wait for it, or stop it with Ctrl+C once, **before** deleting the folder (the state lock is released automatically; never delete while it runs).
2. **Replace the folder:** move the old one aside (`mv $OLD ${OLD}-old`), unzip the latest `eksmultihub.zip` there, then restore the files:
   ```bash
   cp -p ~/tf-keep/01-edge/* <new>/infra/01-edge/
   cp -p ~/tf-keep/02-eks/* <new>/infra/02-eks/ 2>/dev/null || true
   cp -p ~/tf-keep/00/* <new>/infra/00-state-bootstrap/ 2>/dev/null || true
   ```
3. **Reconnect and check nothing changed** (layer 01 is unchanged between the zips, so the plan must show no differences, or only the pending certificate/CloudFront items while the domain is not active):
   ```bash
   cd <new>/infra/01-edge
   terraform init -backend-config=backend.hcl
   terraform state list              # same resources as before
   terraform plan                    # read it: no "destroy", no "replace" for the zone
   ```
   If `plan` wants to **destroy or replace the Route 53 zone**, stop and do not apply: the `domain_name` in `terraform.tfvars` differs from the one the zone was created with. It must be `omkishorjungshrestha.com.np`.
4. Delete the old folder only after step 3 looks right: `rm -rf ${OLD}-old`.
5. Keep waiting for the domain. When active: `dig NS omkishorjungshrestha.com.np @8.8.8.8 +short` shows the four AWS names; then `terraform apply` in `infra/01-edge`.

Layer 02 starts later; copy `terraform.tfvars.example` to `terraform.tfvars` there, set your values (`allowed_ssh_cidrs`, `key_pair_name`, `git_repo_url`, `edge_state_bucket`), and write its `backend.hcl` from the bucket name as for layer 01 (`key = "multihub/02-eks/terraform.tfstate"`).
