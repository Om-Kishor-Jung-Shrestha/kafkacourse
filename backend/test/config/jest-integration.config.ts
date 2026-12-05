import type { Config } from 'jest';
import { base, junit } from './jest-base';

/**
 * Integration tests: real PostgreSQL (Prisma) and real Redis (BullMQ / ioredis) from docker-compose.test.yml.
 * Run serially (shared infrastructure). A missing service FAILS the run as "BLOCKED" — it is never reported as a pass.
 */
const config: Config = {
  ...base,
  displayName: 'backend:integration',
  testMatch: ['<rootDir>/test/integration/**/*.spec.ts'],
  globalSetup: '<rootDir>/test/config/global-setup-integration.js',
  maxWorkers: 1,
  testTimeout: 40_000,
  forceExit: true, // BullMQ / ioredis may keep sockets open for a moment after the last test
  coverageDirectory: '<rootDir>/reports/coverage/integration',
  reporters: junit('integration'),
};

export default config;
