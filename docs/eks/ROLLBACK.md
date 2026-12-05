# Container rollback strategy

**Principle:** the cluster runs exactly what Git (`gitops/dev`) says, by image **digest**. Rolling back = putting the previous digests back in Git. Old images stay in ECR (immutable tags, newest 30 kept).

| Layer | Mechanism |
|---|---|
| Kubernetes | `progressDeadlineSeconds: 300` and readiness/startup probes on backend and frontend: a release that cannot become ready is marked failed instead of hanging. Frontend uses a rolling update (`maxUnavailable: 0`): old pods keep serving until new ones are ready. `revisionHistoryLimit: 5`. |
| Pipeline (automatic) | Stage *Deploy to dev*: after promoting digests it waits for the new images to run and for the rollout + smoke test. If either fails → `scripts/ci/gitops-rollback.sh` runs `git revert` on the deploy commit in `gitops/dev` → Argo CD re-applies the previous digests → the build is marked **FAILED** and you get an email saying the previous release was restored. |
| Manual | `GIT_REPO_URL=… GIT_USERNAME=… GIT_TOKEN=… scripts/ops/rollback.sh` — same revert, then waits until the old images run. Or revert the `deploy(dev): …` commit on `gitops/dev` yourself (any Git client); Argo CD syncs it. |
| Alerts | `DeploymentReplicasMismatch`, `PodCrashLooping`, `HighHttpErrorRate` and `HighHttpLatencyP95` email you if a bad release slips past the checks (Alertmanager). |

## Limits you must know
1. **Backend downtime during a bad release.** The backend runs one replica with a ReadWriteOnce volume, so the strategy is `Recreate`: the old pod stops before the new one starts. A bad release means a short outage until the rollback completes (Git poll ≤ 3 min + rollout). Fixing this needs shared storage (EFS/S3) and then a rolling update.
2. **Databases are not rolled back.** `prisma db push` runs in the PreSync hook before the new pods. Keep schema changes backward compatible (add columns/tables first, remove them a release later); then the previous image keeps working after a rollback. Restoring data = EBS snapshots (not automated here).
3. **Argo CD polls Git every ~3 minutes** (no webhook). Click *Refresh* in the Argo CD UI to apply a rollback immediately.
4. **First deploy:** the all-zero placeholder digests mean there is nothing to roll back to; a failed first deploy stays down (and emails).
5. Argo CD's own UI "Rollback" button does not work with automated sync (it is disabled while auto-sync is on) — use the Git revert above; that is the audited path.
6. Rollback commits are `rollback(dev): revert <sha>`; the script refuses to revert the same deploy twice.
