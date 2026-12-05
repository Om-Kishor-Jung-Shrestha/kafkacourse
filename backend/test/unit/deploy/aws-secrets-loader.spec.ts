import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as nodeUtil from 'util';
const loader = require('../../../scripts/load-aws-secrets.js');

const { loadSecrets, parseSecret, toDotenv, classifyAwsError, SecretsError } = loader;

const SECRET_VALUE_A = 'A'.repeat(40) + '-unit-test-only';
const SECRET_VALUE_B = 'B'.repeat(40) + '-unit-test-only';
const good = () => ({ JWT_ACCESS_SECRET: SECRET_VALUE_A, JWT_REFRESH_SECRET: SECRET_VALUE_B, DATABASE_URL: 'postgresql://u:p@db:5432/x', DIRECT_DATABASE_URL: 'postgresql://u:p@db:5432/x', STRIPE_SECRET_KEY: 'sk_test_unit' });
const awsReturns = (obj: unknown) => jest.fn().mockResolvedValue(typeof obj === 'string' ? obj : JSON.stringify(obj));
const awsFails = (stderr: string, code?: string) => jest.fn().mockRejectedValue({ stderr, message: stderr, code });

let dir: string;
let target: string;
const baseEnv = () => ({ AWS_SECRET_ID: 'unit/test/secret', AWS_REGION: 'ap-southeast-2', SECRETS_TARGET_FILE: target });
const run = (over: Record<string, unknown> = {}) => loadSecrets({ env: baseEnv(), repoRoot: path.join(dir, 'repo'), ...over });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secrets-test-'));
  target = path.join(dir, 'host-env', 'multihub', '.env');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('AWS secret retrieval succeeds', () => {
  it('writes the env file with owner-only permissions (file 0600, directory 0700) and reports only counts', async () => {
    const runner = awsReturns(good());
    const result = await run({ runner });
    expect(result).toEqual({ source: 'aws-secrets-manager', keys: 5, target });
    expect(fs.statSync(target).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(target)).mode & 0o777).toBe(0o700);
    const parsed = (nodeUtil as any).parseEnv(fs.readFileSync(target, 'utf8'));
    expect(parsed).toEqual(good());
  });

  it('asks the AWS CLI for exactly that secret, region and the AWSCURRENT stage, and requests only SecretString', async () => {
    const runner = awsReturns(good());
    await run({ runner });
    expect(runner).toHaveBeenCalledWith(['secretsmanager', 'get-secret-value', '--secret-id', 'unit/test/secret', '--region', 'ap-southeast-2', '--version-stage', 'AWSCURRENT', '--query', 'SecretString', '--output', 'text']);
  });

  it('--check validates without writing anything', async () => {
    const result = await run({ runner: awsReturns(good()), dryRun: true });
    expect(result.source).toBe('aws-secrets-manager');
    expect(fs.existsSync(target)).toBe(false);
  });

  it('replacing an existing file is atomic and leaves no temp files behind', async () => {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'OLD=1\n');
    await run({ runner: awsReturns(good()) });
    expect(fs.readFileSync(target, 'utf8')).toContain('JWT_ACCESS_SECRET');
    expect(fs.readdirSync(path.dirname(target)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('a failed write leaves the PREVIOUS file untouched and no partial secret file', async () => {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'OLD=1\n');
    const failingFs = { ...fs, renameSync: () => { throw new Error('disk full'); } };
    await expect(run({ runner: awsReturns(good()), fsImpl: failingFs })).rejects.toThrow('disk full');
    expect(fs.readFileSync(target, 'utf8')).toBe('OLD=1\n');
    expect(fs.readdirSync(path.dirname(target)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('values with quotes, $, spaces, = and newlines survive the round trip into a Compose-style env file', () => {
    const tricky = { A: "it's", B: 'has "double" and $DOLLAR', C: 'line1\nline2', D: 'a=b c#d', E: 'back\\slash' };
    expect((nodeUtil as any).parseEnv(toDotenv(tricky))).toEqual(tricky);
  });
});

describe('local .env fallback', () => {
  it('AWS not configured (no AWS_SECRET_ID): uses the local workflow, never calls AWS, writes nothing', async () => {
    const runner = jest.fn();
    const result = await loadSecrets({ env: {}, runner, repoRoot: dir });
    expect(result).toEqual({ source: 'local-env', fallbackReason: 'not-configured' });
    expect(runner).not.toHaveBeenCalled();
  });

  it('secret not found + SECRETS_ALLOW_FALLBACK=true: falls back to the local .env (explicit opt-in)', async () => {
    const result = await run({ env: { ...baseEnv(), SECRETS_ALLOW_FALLBACK: 'true' }, runner: awsFails('An error occurred (ResourceNotFoundException) when calling the GetSecretValue operation') });
    expect(result).toEqual({ source: 'local-env', fallbackReason: 'secret-not-found' });
    expect(fs.existsSync(target)).toBe(false);
  });

  it('secret not found WITHOUT the opt-in: fails (a deploy never silently downgrades to dev secrets)', async () => {
    await expect(run({ runner: awsFails('ResourceNotFoundException') })).rejects.toMatchObject({ code: 'NOT_FOUND', exitCode: 2 });
  });

  it.each([
    ['AccessDenied', 'An error occurred (AccessDeniedException) when calling the GetSecretValue operation: User is not authorized', 'ACCESS_DENIED'],
    ['an expired token', 'ExpiredToken: The security token included in the request is expired', 'ACCESS_DENIED'],
    ['throttling', 'ThrottlingException: Rate exceeded', 'THROTTLED'],
    ['a network failure', 'Could not connect to the endpoint URL', 'UNREACHABLE'],
    ['missing credentials', 'Unable to locate credentials', 'UNREACHABLE'],
  ])('%s NEVER falls back, even with SECRETS_ALLOW_FALLBACK=true', async (_name, stderr, code) => {
    await expect(run({ env: { ...baseEnv(), SECRETS_ALLOW_FALLBACK: 'true' }, runner: awsFails(stderr) })).rejects.toMatchObject({ code, exitCode: 2 });
    expect(fs.existsSync(target)).toBe(false);
  });

  it('the AWS CLI not being installed is a clear error', async () => {
    await expect(run({ runner: awsFails('spawn aws ENOENT', 'ENOENT') })).rejects.toMatchObject({ code: 'CLI_MISSING' });
  });
});

describe('invalid secrets fail before anything is written', () => {
  const cases: [string, unknown, string][] = [
    ['malformed JSON', '{not json', 'MALFORMED'],
    ['a JSON array', '[1,2]', 'MALFORMED'],
    ['a JSON string', '"just text"', 'MALFORMED'],
    ['an empty object', '{}', 'EMPTY'],
    ['an empty SecretString', '', 'EMPTY'],
    ['a binary-only secret ("None")', 'None', 'EMPTY'],
    ['a nested object value', { ...good(), NESTED: { a: 1 } }, 'MALFORMED'],
    ['a null value', { ...good(), NOPE: null }, 'MALFORMED'],
    ['an invalid variable name', { ...good(), 'BAD-KEY': 'x' }, 'BAD_KEY'],
    ['a shell-injection style key', { ...good(), 'A=1;rm -rf /': 'x' }, 'BAD_KEY'],
    ['a missing required key', (() => { const g: any = good(); delete g.JWT_REFRESH_SECRET; return g; })(), 'MISSING_KEYS'],
    ['a blank required key', { ...good(), DATABASE_URL: '   ' }, 'MISSING_KEYS'],
    ['a too-short JWT secret', { ...good(), JWT_ACCESS_SECRET: 'short' }, 'WEAK_SECRET'],
    ['the development JWT placeholder', { ...good(), JWT_REFRESH_SECRET: 'dev_refresh_secret_min_32_chars_xxxxxx' }, 'WEAK_SECRET'],
  ];
  it.each(cases)('%s → %s', async (_name, body, code) => {
    await expect(run({ runner: awsReturns(body) })).rejects.toMatchObject({ code });
    expect(fs.existsSync(target)).toBe(false); // no partial values are ever used
  });

  it('honours SECRETS_REQUIRED_KEYS', async () => {
    await expect(run({ env: { ...baseEnv(), SECRETS_REQUIRED_KEYS: 'STRIPE_SECRET_KEY,SMTP_PASS' }, runner: awsReturns(good()) })).rejects.toThrow(/SMTP_PASS/);
  });
});

describe('configuration safety', () => {
  it('AWS_SECRET_ID without a region is an error (no guessing)', async () => {
    await expect(loadSecrets({ env: { AWS_SECRET_ID: 'x', SECRETS_TARGET_FILE: target }, runner: jest.fn(), repoRoot: dir })).rejects.toMatchObject({ code: 'NO_REGION' });
  });

  it.each(['.env', 'multihub.env', 'backend/.env'])("refuses to overwrite the developer's %s", async (rel) => {
    const repo = path.join(dir, 'repo');
    const runner = jest.fn();
    await expect(loadSecrets({ env: { ...baseEnv(), SECRETS_TARGET_FILE: path.join(repo, rel) }, runner, repoRoot: repo })).rejects.toMatchObject({ code: 'UNSAFE_TARGET' });
    expect(runner).not.toHaveBeenCalled();
  });

  it('refuses any target inside the repository / Docker build context', async () => {
    const repo = path.join(dir, 'repo');
    await expect(loadSecrets({ env: { ...baseEnv(), SECRETS_TARGET_FILE: path.join(repo, 'config', 'prod.env') }, runner: jest.fn(), repoRoot: repo })).rejects.toMatchObject({ code: 'UNSAFE_TARGET' });
  });
});

describe('secret values are never exposed', () => {
  const secrets = Object.values(good());
  const leaks = (text: string) => secrets.filter((s) => text.includes(s));

  it('not in the result, the log callback or any thrown error — for success AND every failure path', async () => {
    const logged: string[] = [];
    const outputs: string[] = [];
    const ok = await run({ runner: awsReturns(good()), log: (m: string) => logged.push(m) });
    outputs.push(JSON.stringify(ok));
    for (const body of ['{not json', { ...good(), JWT_ACCESS_SECRET: SECRET_VALUE_A.slice(0, 10) }, (() => { const g: any = good(); delete g.DATABASE_URL; return g; })()]) {
      try { await run({ runner: awsReturns(body), log: (m: string) => logged.push(m) }); } catch (e: any) { outputs.push(String(e.message), String(e.code)); }
    }
    expect(leaks([...logged, ...outputs].join('\n'))).toEqual([]);
  });

  it('an AWS error message that happens to contain the value is NOT echoed (errors are classified, not forwarded)', () => {
    const err = classifyAwsError({ stderr: `AccessDenied ${SECRET_VALUE_A}`, message: SECRET_VALUE_A });
    expect(err).toBeInstanceOf(SecretsError);
    expect(err.message).not.toContain(SECRET_VALUE_A);
    const generic = classifyAwsError({ stderr: `weird failure ${SECRET_VALUE_A}` });
    expect(generic.message).not.toContain(SECRET_VALUE_A);
  });

  it('parseSecret errors name keys, never values', () => {
    try { parseSecret(JSON.stringify({ ...good(), JWT_ACCESS_SECRET: 'tiny' })); } catch (e: any) { expect(e.message).toContain('JWT_ACCESS_SECRET'); expect(e.message).not.toContain('tiny'); return; }
    throw new Error('expected a failure');
  });
});
