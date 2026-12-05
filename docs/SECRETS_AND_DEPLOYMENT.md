# Secrets & deployment

## Design (one mechanism)
Secrets are fetched **on the deployment host, before `docker compose up`**, by `backend/scripts/load-aws-secrets.js` (plain Node + the AWS CLI, using the host's credential chain — the EC2 instance role in production). Nothing is baked into images, build args or the frontend bundle, and the application containers contain no AWS CLI/SDK.

```bash
export AWS_REGION=eu-west-1                       # non-secret
export AWS_SECRET_ID=arn:aws:secretsmanager:…     # secret name or ARN (non-secret)
cd backend && npm run secrets:check               # validate only, writes nothing
npm run secrets:load                              # writes /opt/environments/multihub/.env (dir 0700, file 0600, atomic)
cd .. && docker compose up -d                     # compose already reads that file last, so it wins
```

The secret's `SecretString` is a **flat JSON object** (`{"JWT_ACCESS_SECRET":"…","DATABASE_URL":"…"}`); values may be strings, numbers or booleans.

## Precedence and failure policy
| Situation | Result |
|---|---|
| `AWS_SECRET_ID` unset (developer machine) | AWS "not configured" → existing local `.env` workflow, exit 0, nothing written |
| Secret loaded and valid | written to the host env file; `source=aws-secrets-manager keys=N` is printed (counts only) |
| Secret does not exist | **fails** (exit 2) unless the operator sets `SECRETS_ALLOW_FALLBACK=true`, then local `.env` is used |
| AccessDenied / expired credentials | **always fails** (exit 2) — never hides an IAM or KMS misconfiguration |
| Network outage / throttling / AWS CLI missing | **always fails** (exit 2) |
| Malformed or empty JSON, bad key names, non-scalar values | fails (exit 1); no partial values are used |
| Missing required keys (`SECRETS_REQUIRED_KEYS`, default `JWT_ACCESS_SECRET,JWT_REFRESH_SECRET,DATABASE_URL,DIRECT_DATABASE_URL`) | fails (exit 1) |
| JWT secret < 32 chars or a development placeholder | fails (exit 1) |
| Target inside the repo / build context, or a developer's `.env` | refused |

Error text is classified and value-free; AWS stderr is never echoed. To see which source was used, read the `[secrets] source=…` line.

## IAM (least privilege)
```json
{ "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Action": "secretsmanager:GetSecretValue",
                  "Resource": "arn:aws:secretsmanager:<region>:<account>:secret:<name>-??????" }] }
```
Scope `Resource` to the exact secret (the 6-character suffix is why `-??????` is used when you only know the name). If the secret uses a customer-managed KMS key, also allow `kms:Decrypt` on **that key only** (and make sure the key policy permits the role). Do not grant `secretsmanager:*` or `Resource: "*"`. Organization SCPs / permission boundaries are not bypassed: a denial surfaces as `ACCESS_DENIED`.

## Non-root containers
Production images (`backend/Dockerfile`, `frontend/Dockerfile`) create a dedicated user in the **final** stage (uid/gid 10001), copy files with `--chown`, own only the writable paths (uploads / Next cache), and end with `USER`. The Compose dev stack uses the images' `node` user and no `user:` override (except the one-shot `storage-init` helper that prepares the uploads directory). Verify:

```bash
scripts/verify-non-root.sh                                    # builds both images, fails if UID is 0
docker compose exec backend id -u                              # running stack: must not print 0
```

## Rotation
Any credential that was ever pasted into chat, tickets or the reference text files (`curlawssecret.txt`, `secretmanagr.txt`) must be treated as exposed: rotate it in AWS and update the secret.
