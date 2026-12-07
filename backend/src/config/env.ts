// RULE-08: NEVER use process.env in business logic. Import only from here.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as nodeUtil from 'node:util';

/**
 * Fallback loader for backend/.env. The app previously read ONLY process.env, so backend/.env was ignored by `npm run start:dev`,
 * and inside Docker compose passes unset variables as EMPTY strings (which also hid backend/.env). Now: a variable that is
 * missing OR empty in the real environment is filled from backend/.env; real, non-empty environment values always win.
 * Skipped under Jest so tests stay hermetic.
 */
function loadDotEnvFallback(): void {
  if (process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test') return;
  try {
    const file = resolve(process.cwd(), '.env');
    const parseEnv = (nodeUtil as unknown as { parseEnv?: (s: string) => Record<string, string> }).parseEnv;
    if (!parseEnv || !existsSync(file)) return;
    for (const [key, value] of Object.entries(parseEnv(readFileSync(file, 'utf8')))) {
      if (!process.env[key] && value) process.env[key] = value;
    }
  } catch {
    /* an unreadable .env must never stop the server from booting */
  }
}
loadDotEnvFallback();

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const parsedRedisUrl = new URL(REDIS_URL);

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3001', 10),
  serviceName: process.env.SERVICE_NAME ?? 'multihub-backend',

  // DATABASE_URL is what PrismaClient uses at runtime for every query — in
  // the Dockerized stack this goes through PgBouncer (connection pooling,
  // transaction mode) for efficient concurrent access. DIRECT_DATABASE_URL
  // bypasses the pooler and talks straight to Postgres; Prisma needs this
  // for schema operations (`migrate`/`db push`) because PgBouncer's
  // transaction-pooling mode doesn't support the prepared statements those
  // commands require. See prisma/schema.prisma's `directUrl`.
  databaseUrl: process.env.DATABASE_URL ?? '',
  directDatabaseUrl: process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL ?? '',

  redisUrl: REDIS_URL,
  // Parsed out separately because BullMQ's `connection` option wants a
  // {host, port} object (or an ioredis instance), not a connection string.
  redisHost: parsedRedisUrl.hostname,
  redisPort: parseInt(parsedRedisUrl.port || '6379', 10),
  // Credentials embedded in REDIS_URL (redis://:password@host:6379 — what the Kubernetes deployment uses). The ioredis client reads
  // them from the URL itself; BullMQ gets a {host, port} object, so it needs them separately. Empty string = no authentication.
  redisUsername: decodeURIComponent(parsedRedisUrl.username),
  redisPassword: decodeURIComponent(parsedRedisUrl.password),

  // ── Auth (JWT) ──────────────────────────────────────────────────────
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? 'dev_access_secret_min_32_chars_xxxxxxx',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? 'dev_refresh_secret_min_32_chars_xxxxxx',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',

  // ── E2E test support (OFF by default; never honoured when NODE_ENV=production) ──
  testSupport: {
    enabled: process.env.E2E_TEST_SUPPORT === 'true',
    token: process.env.E2E_TEST_SUPPORT_TOKEN ?? '',
  },

  // ── Google OAuth ────────────────────────────────────────────────────
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
  googleCallbackUrl: process.env.GOOGLE_CALLBACK_URL ?? 'http://localhost:3001/api/auth/google/callback',
  get googleOAuthConfigured(): boolean {
    return Boolean(this.googleClientId && this.googleClientSecret);
  },

  // ── Stripe ──────────────────────────────────────────────────────────
  stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
  get stripeConfigured(): boolean {
    return Boolean(this.stripeSecretKey && this.stripeSecretKey.startsWith('sk_'));
  },

  // ── Storage strategy (RULE-12) ──────────────────────────────────────
  // Default provider for a fresh install ('local' | 's3' | 'cloudinary'); admins can switch it at runtime (stored in the DB).
  storageStrategy: process.env.STORAGE_PROVIDER || process.env.STORAGE_STRATEGY || 'local',
  // HMAC secret for short-lived signed file URLs (defaults to a key derived from the JWT secret).
  fileUrlSecret: process.env.FILE_URL_SECRET ?? '',
  localUploadPath: process.env.LOCAL_UPLOAD_PATH ?? './uploads',

  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME ?? '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY ?? '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET ?? '',

  awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID ?? '',
  awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? '',
  awsS3Region: (process.env.AWS_S3_REGION || 'us-east-1').trim(),
  awsS3Bucket: (process.env.AWS_S3_BUCKET ?? '').trim(),

  // ── SMTP / Email ─────────────────────────────────────────────────────
  // SMTP_USER/SMTP_PASS are optional — MailHog (the default, Dockerized
  // SMTP catcher) needs no auth at all. Set both to use a real provider
  // (Gmail, SendGrid, etc); nodemailer's `auth` block is omitted entirely
  // when they're empty, since passing `{ user: '', pass: '' }` to some
  // SMTP servers is treated as a (failing) auth attempt rather than "no
  // auth" — see email.service.ts.
  smtpHost: process.env.SMTP_HOST ?? 'localhost',
  smtpPort: parseInt(process.env.SMTP_PORT ?? '1025', 10),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER ?? '',
  smtpPass: process.env.SMTP_PASS ?? '',
  smtpFromEmail: process.env.SMTP_FROM_EMAIL ?? 'noreply@multihub.dev',
  smtpFromName: process.env.SMTP_FROM_NAME ?? 'MultiHub',

  // ── Dapr ─────────────────────────────────────────────────────────────
  daprEnabled: process.env.DAPR_ENABLED !== 'false',
  // Where the Dapr sidecar is. 127.0.0.1 when it shares the backend's network namespace (docker-compose.yml: network_mode
  // service:backend); set DAPR_HOST to the sidecar's service name when it runs as a separate container (tests).
  daprHost: process.env.DAPR_HOST ?? '127.0.0.1',
  daprHttpPort: parseInt(process.env.DAPR_HTTP_PORT ?? '3500', 10),
  daprGrpcPort: parseInt(process.env.DAPR_GRPC_PORT ?? '50001', 10),
  daprAppId: process.env.DAPR_APP_ID ?? 'multihub-backend',

  // ── URLs ─────────────────────────────────────────────────────────────
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  baseUrl: process.env.BASE_URL ?? 'http://localhost:3001',

  // ── Platform ─────────────────────────────────────────────────────────
  platformCommissionPercent: parseFloat(process.env.PLATFORM_COMMISSION_PERCENT ?? '30'),
  dictionaryVersion: parseInt(process.env.DICTIONARY_VERSION ?? '1', 10),
  adminInviteExpirationHours: parseInt(process.env.ADMIN_INVITE_EXPIRATION_HOURS ?? '24', 10),

  // ── BullMQ / Outbox ──────────────────────────────────────────────────
  bullmqConcurrency: parseInt(process.env.BULLMQ_CONCURRENCY ?? '2', 10),
  outboxPollIntervalMs: parseInt(process.env.OUTBOX_POLL_INTERVAL_MS ?? '500', 10),
  outboxBatchSize: parseInt(process.env.OUTBOX_BATCH_SIZE ?? '50', 10),
  outboxMaxAttempts: parseInt(process.env.OUTBOX_MAX_ATTEMPTS ?? '8', 10), // then dead-lettered
  outboxLeaseMs: parseInt(process.env.OUTBOX_LEASE_MS ?? '30000', 10),
  outboxRetentionDays: parseInt(process.env.OUTBOX_RETENTION_DAYS ?? '7', 10),
  inboxLeaseMs: parseInt(process.env.INBOX_LEASE_MS ?? '60000', 10),
  inboxRetentionDays: parseInt(process.env.INBOX_RETENTION_DAYS ?? '30', 10),
  // Dapr SDK server (subscriptions). The sidecar's --app-port must point here.
  daprAppPort: parseInt(process.env.DAPR_APP_PORT ?? '3002', 10),
  // CPU-bound work runs in a fixed pool of worker threads (never one thread per job).
  workerPoolSize: parseInt(process.env.WORKER_POOL_SIZE ?? '2', 10),
  workerTaskTimeoutMs: parseInt(process.env.WORKER_TASK_TIMEOUT_MS ?? '60000', 10),
  workerMaxQueue: parseInt(process.env.WORKER_MAX_QUEUE ?? '100', 10),
  workerMaxOldGenMb: parseInt(process.env.WORKER_MAX_OLD_GEN_MB ?? '256', 10),
  workersEnabled: process.env.BULLMQ_WORKERS_ENABLED !== 'false',

  // ── Logging (Pino) / Metrics ─────────────────────────────────────────
  logLevel: process.env.LOG_LEVEL ?? 'info',
  logPretty: process.env.LOG_PRETTY === 'true',
  // Metrics are served on the same port as the rest of the app (GET
  // /metrics on `port` above) — deliberately no separate METRICS_PORT, to
  // avoid a config option that doesn't correspond to any real listener.
  metricsEnabled: process.env.METRICS_ENABLED !== 'false',

  // ── OpenTelemetry ────────────────────────────────────────────────────
  otelEnabled: process.env.OTEL_ENABLED === 'true',
  otelExporterOtlpEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://otel-collector:4318',
  otelServiceName: process.env.OTEL_SERVICE_NAME ?? 'multihub-backend',
} as const;

export type Env = typeof env;
