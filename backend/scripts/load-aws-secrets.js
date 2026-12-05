#!/usr/bin/env node
/**
 * Deploy-time secret loader: AWS Secrets Manager FIRST, local .env as the (explicit) fallback.
 *
 * Runs on the DEPLOYMENT HOST (or CI agent) BEFORE `docker compose up` — never inside an application image, never at image build time.
 * It reads ONE secret whose SecretString is a flat JSON object ({"JWT_ACCESS_SECRET": "...", ...}) and writes it, atomically and with
 * 0600 permissions, to the host-wide env file that docker-compose.yml already reads last (so it wins):
 *     /opt/environments/multihub/.env
 *
 * Plain Node (no npm dependencies) + the AWS CLI on the deploy host, using the host's own credentials (EC2 instance role / profile).
 *
 * Configuration (all NON-secret):
 *   AWS_SECRET_ID                 secret name or ARN. UNSET → AWS is "not configured" → local .env workflow (exit 0, nothing written).
 *   AWS_REGION                    required when AWS_SECRET_ID is set
 *   SECRETS_REQUIRED_KEYS         comma list; default JWT_ACCESS_SECRET,JWT_REFRESH_SECRET,DATABASE_URL,DIRECT_DATABASE_URL
 *   SECRETS_ALLOW_FALLBACK=true   permit falling back to the local .env when the secret does NOT EXIST (ResourceNotFound). Default: off.
 *                                 AccessDenied / network / throttling / bad JSON / missing keys NEVER fall back — a production
 *                                 deploy must not silently start with development secrets.
 *   SECRETS_TARGET_FILE           default /opt/environments/multihub/.env
 *
 * Exit codes: 0 ok (aws or local fallback), 1 configuration / validation error, 2 AWS retrieval error. Values are NEVER printed.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const DEFAULT_TARGET = '/opt/environments/multihub/.env';
const DEFAULT_REQUIRED = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'DATABASE_URL', 'DIRECT_DATABASE_URL'];
const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Development defaults that must never reach a deployment. */
const DEV_PLACEHOLDERS = ['dev_access_secret_min_32_chars_xxxxxxx', 'dev_refresh_secret_min_32_chars_xxxxxx'];

class SecretsError extends Error {
  constructor(code, message, exitCode = 1) { super(message); this.name = 'SecretsError'; this.code = code; this.exitCode = exitCode; }
}

/** Runs the AWS CLI. Injectable so tests never touch AWS. Resolves with stdout; rejects with { code, stderr }. */
function runAwsCli(args) {
  return new Promise((resolve, reject) => {
    execFile('aws', args, { maxBuffer: 5 * 1024 * 1024, timeout: 30_000 }, (err, stdout, stderr) => {
      if (err) return reject({ code: err.code, stderr: String(stderr || ''), message: err.message });
      resolve(String(stdout));
    });
  });
}

/** Maps an AWS CLI failure to a safe, value-free error. The raw stderr is classified, never echoed. */
function classifyAwsError(e) {
  const text = `${e?.stderr ?? ''} ${e?.message ?? ''}`;
  if (e?.code === 'ENOENT') return new SecretsError('CLI_MISSING', 'The AWS CLI is not installed on this host.', 2);
  if (/ResourceNotFoundException|can'?t find the specified secret/i.test(text)) return new SecretsError('NOT_FOUND', 'The configured secret does not exist in AWS Secrets Manager.', 2);
  if (/AccessDenied|not authorized|UnrecognizedClient|InvalidClientTokenId|ExpiredToken|SignatureDoesNotMatch/i.test(text)) return new SecretsError('ACCESS_DENIED', 'Access to the secret was denied (check the instance role / IAM policy and the KMS key policy).', 2);
  if (/Throttling|TooManyRequests|Rate exceeded/i.test(text)) return new SecretsError('THROTTLED', 'AWS Secrets Manager throttled the request; retry shortly.', 2);
  if (/Could not connect|Connect timeout|EndpointConnectionError|Unable to locate credentials|Name or service not known|timed out|ETIMEDOUT/i.test(text) || e?.code === 'ETIMEDOUT') return new SecretsError('UNREACHABLE', 'AWS Secrets Manager could not be reached (network or credentials).', 2);
  return new SecretsError('AWS_ERROR', 'AWS Secrets Manager returned an error.', 2);
}

async function fetchSecretString({ secretId, region }, runner = runAwsCli) {
  let out;
  try {
    out = await runner(['secretsmanager', 'get-secret-value', '--secret-id', secretId, '--region', region, '--version-stage', 'AWSCURRENT', '--query', 'SecretString', '--output', 'text']);
  } catch (e) { throw classifyAwsError(e); }
  const text = String(out ?? '').trim();
  // `--output text` prints "None" for a binary-only secret (no SecretString).
  if (!text || text === 'None') throw new SecretsError('EMPTY', 'The secret is empty or has no SecretString.');
  return text;
}

/** Parses + validates the secret JSON. Throws SecretsError (never echoing any value) unless EVERYTHING is valid — no partial use. */
function parseSecret(secretString, requiredKeys = DEFAULT_REQUIRED) {
  let obj;
  try { obj = JSON.parse(secretString); } catch { throw new SecretsError('MALFORMED', 'The secret is not valid JSON.'); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new SecretsError('MALFORMED', 'The secret must be a flat JSON object of KEY: value pairs.');
  const entries = Object.entries(obj);
  if (entries.length === 0) throw new SecretsError('EMPTY', 'The secret JSON object has no keys.');
  const env = {};
  for (const [k, v] of entries) {
    if (!KEY_RE.test(k)) throw new SecretsError('BAD_KEY', `The secret contains an invalid variable name (${JSON.stringify(k.slice(0, 40))}).`);
    if (v === null || typeof v === 'object') throw new SecretsError('MALFORMED', `The value of ${k} must be a string, number or boolean (found ${v === null ? 'null' : Array.isArray(v) ? 'array' : 'object'}).`);
    env[k] = String(v);
  }
  const missing = requiredKeys.filter((k) => !env[k] || !env[k].trim());
  if (missing.length) throw new SecretsError('MISSING_KEYS', `The secret is missing required keys: ${missing.join(', ')}.`);
  for (const k of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (env[k] !== undefined && (env[k].length < 32 || DEV_PLACEHOLDERS.includes(env[k]))) throw new SecretsError('WEAK_SECRET', `${k} is shorter than 32 characters or is a development placeholder — refusing to deploy it.`);
  }
  return env;
}

/** Serialises to the dotenv syntax Docker Compose's env_file understands. Single quotes = literal; otherwise double quotes with escapes. */
function toDotenv(env) {
  const q = (v) => (/['\n\r]/.test(v) ? `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/\r/g, '\\r').replace(/\n/g, '\\n')}"` : `'${v}'`);
  return `# Generated by backend/scripts/load-aws-secrets.js — do not edit; it is replaced on every deploy.\n${Object.keys(env).sort().map((k) => `${k}=${q(env[k])}`).join('\n')}\n`;
}

/** Atomic, owner-only write: temp file in the SAME directory (0600, fsynced) → rename. A reader sees the old file or the new one, never half. */
function writeAtomic(target, content, fsImpl = fs) {
  const dir = path.dirname(target);
  fsImpl.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fsImpl.chmodSync(dir, 0o700); } catch { /* not owner of a pre-existing dir: leave it */ }
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  let fd;
  try {
    fd = fsImpl.openSync(tmp, 'wx', 0o600);
    fsImpl.writeSync(fd, content);
    fsImpl.fsyncSync(fd);
    fsImpl.closeSync(fd); fd = undefined;
    fsImpl.chmodSync(tmp, 0o600);
    fsImpl.renameSync(tmp, target);
  } catch (e) {
    if (fd !== undefined) { try { fsImpl.closeSync(fd); } catch { /* ignore */ } }
    try { fsImpl.unlinkSync(tmp); } catch { /* ignore */ }
    throw e;
  }
}

/** Refuses to ever overwrite a developer's own env files. */
function assertSafeTarget(target, repoRoot) {
  const resolved = path.resolve(target);
  for (const name of ['.env', 'multihub.env', '.env.example']) {
    if (resolved === path.resolve(repoRoot, name) || resolved === path.resolve(repoRoot, 'backend', name)) throw new SecretsError('UNSAFE_TARGET', `Refusing to overwrite ${name} in the repository. Use the host-wide file (${DEFAULT_TARGET}).`);
  }
  if (resolved.startsWith(path.resolve(repoRoot) + path.sep)) throw new SecretsError('UNSAFE_TARGET', 'The target env file must live OUTSIDE the repository / Docker build context.');
}

/**
 * Core flow. Returns { source: 'aws-secrets-manager' | 'local-env', keys?: number, target?: string, fallbackReason?: string }.
 * Never returns, logs or throws with any secret value.
 */
async function loadSecrets({ env = process.env, runner = runAwsCli, fsImpl = fs, repoRoot = path.resolve(__dirname, '..', '..'), dryRun = false, log = () => {} } = {}) {
  const secretId = (env.AWS_SECRET_ID || '').trim();
  if (!secretId) {
    log('AWS_SECRET_ID is not set → AWS Secrets Manager is not configured; using the local .env workflow.');
    return { source: 'local-env', fallbackReason: 'not-configured' };
  }
  const region = (env.AWS_REGION || env.AWS_DEFAULT_REGION || '').trim();
  if (!region) throw new SecretsError('NO_REGION', 'AWS_SECRET_ID is set but AWS_REGION is not.');
  const target = env.SECRETS_TARGET_FILE || DEFAULT_TARGET;
  assertSafeTarget(target, repoRoot);
  const required = env.SECRETS_REQUIRED_KEYS ? env.SECRETS_REQUIRED_KEYS.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_REQUIRED;

  let secretString;
  try {
    secretString = await fetchSecretString({ secretId, region }, runner);
  } catch (e) {
    if (e instanceof SecretsError && e.code === 'NOT_FOUND' && env.SECRETS_ALLOW_FALLBACK === 'true') {
      log('The secret was not found and SECRETS_ALLOW_FALLBACK=true → using the local .env workflow.');
      return { source: 'local-env', fallbackReason: 'secret-not-found' };
    }
    throw e;
  }
  const values = parseSecret(secretString, required);
  if (!dryRun) writeAtomic(target, toDotenv(values), fsImpl);
  return { source: 'aws-secrets-manager', keys: Object.keys(values).length, target: dryRun ? undefined : target };
}

async function main(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--check');
  try {
    const r = await loadSecrets({ dryRun, log: (m) => console.log(`[secrets] ${m}`) });
    if (r.source === 'aws-secrets-manager') console.log(`[secrets] source=aws-secrets-manager keys=${r.keys}${r.target ? ` written=${r.target} mode=0600` : ' (check only, nothing written)'}`);
    else console.log(`[secrets] source=local-env reason=${r.fallbackReason}`);
    return 0;
  } catch (e) {
    console.error(`[secrets] ERROR (${e.code ?? 'UNEXPECTED'}): ${e instanceof SecretsError ? e.message : 'unexpected failure while loading secrets'}`);
    return e instanceof SecretsError ? e.exitCode : 1;
  }
}

module.exports = { loadSecrets, parseSecret, toDotenv, writeAtomic, fetchSecretString, classifyAwsError, assertSafeTarget, SecretsError, DEFAULT_REQUIRED, DEFAULT_TARGET };
if (require.main === module) main().then((c) => process.exit(c));
