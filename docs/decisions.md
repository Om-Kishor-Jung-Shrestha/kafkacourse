# Decisions, trade-offs and open questions

1. **GitOps with Argo CD (Helm-installed)**: Jenkins never `kubectl apply`s the app. It pushes image **digests** to branch `gitops/dev`; Argo CD syncs. Rollback = `git revert`. The agent has edit rights only in `multihub-dev`/`multihub-test` and view elsewhere.
2. **Postgres in the cluster** (StatefulSet, gp3) rather than RDS: matches the compose stack and the practice scope; no backups beyond EBS. Move to RDS before anything real.
3. **CloudFront → NLB over HTTP**: the NLB has no certificate, so the origin leg is plain HTTP inside AWS's network; viewers always use HTTPS. Hardening path: ACM-less internal TLS on Kong + `origin_protocol_policy = https-only`, and a secret `X-Origin-Verify` header checked by Kong so the NLB cannot be used directly.
4. **One backend replica**: uploads are on a ReadWriteOnce volume. Scaling out needs EFS or S3/Cloudinary storage first.
5. **Ops UIs are public-but-locked** (WAF IP allow-list + Kong basic-auth + tool login) because you asked to open them in a browser; `port-forward-ops.sh` is the zero-exposure alternative. Dynamic home IP ⇒ update `ops_allowed_cidrs`.
6. **E2E policy**: failure ⇒ UNSTABLE, pipeline continues (START_HERE's older `buildResult:'SUCCESS'` snippet is superseded: UNSTABLE keeps the failure visible).
7. **Sonar** runs only on exact `main`; Community Build has no branch/PR analysis. Token distribution via SSM instead of Jenkins credentials.
8. **Grafana Alloy replaces Promtail** (Promtail is deprecated by Grafana) in compose and Kubernetes.
9. **WAF Common rules start in `count` mode**: the rule set blocks request bodies > 8 KB, which would break file/video uploads. Review sampled requests, then set `waf_managed_rules_action = "block"` (and add an exclusion for upload paths if needed).
10. **Jenkins home and SonarQube data** are separate EBS volumes (survive instance replacement) but are destroyed with layer 2 — copy anything you need first.
11. **Capacity risk**: the 4 GiB application nodes carry Kong, Dapr, Argo CD and the app; monitoring pods may land there too. Decision rule: measure first (`kubectl top`, Grafana), then ask before changing instance sizes.
12. **Open: key pair name spelling** (`omkishorjungshrestha` vs the `.pem` file name `omkihsorjungshrestha`). EKS worker nodes do not use the key pair (use SSM Session Manager).
13. **Open: chart/image versions** (`lbc 1.14.0`, `kong/ingress 0.20.0`, `dapr-dashboard 0.15.0`, `argo-cd 7.7.16`, Sonar `26.1.0.118079-community`, RedisInsight 2.60.0, kafka-ui 0.7.2 …) were chosen from memory and must be confirmed with `helm search repo --versions` / the registries before the first apply.
14. **Alerting via Gmail app password**: the password lives only in a cluster Secret (Alertmanager) and SSM SecureString (Jenkins). Gmail may rate-limit or flag bulk mail; for production use SES or a transactional provider. Recipient list = `ALERT_EMAIL_TO`.
15. **Rollback = Git revert of the deploy commit** (automatic on failed rollout/smoke, manual script). Does not undo database changes; backend is `Recreate` so a bad release means a short outage (ROLLBACK.md). Jenkins metrics rely on the Prometheus plugin metric names (`default_jenkins_builds_last_build_result_ordinal`, …) — confirm them at `http://<controller>:8080/prometheus` after the first build.

16. **DNSSEC on by default** (`infra/01-edge/dnssec.tf`): Route 53 signs the zone (KMS ECC_NIST_P256 in us-east-1, ~$1/month). The DS record is a manual step at the registrar after delegation works; for subdomain delegation it is optional/limited by registrar support.
