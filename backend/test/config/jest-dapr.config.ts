import type { Config } from 'jest';
import { base, junit } from './jest-base';

/**
 * Real-broker tests: the production event path — Dapr SDK (DaprClient / DaprServer) → Dapr sidecar → Kafka + Redis Streams.
 * Needs the `events` stack from docker-compose.test.yml (kafka-test, redis-test, daprd-test). A missing sidecar FAILS the
 * run as BLOCKED; it is never reported as a pass.   Run:  ./scripts/test.sh events
 */
const config: Config = {
  ...base,
  displayName: 'backend:dapr',
  testMatch: ['<rootDir>/test/dapr/**/*.spec.ts'],
  setupFiles: ['<rootDir>/test/config/setup-env-dapr.ts'],
  maxWorkers: 1,
  testTimeout: 120_000,
  forceExit: true, // the Dapr SDK server / client keep sockets open
  coverageDirectory: '<rootDir>/reports/coverage/dapr',
  reporters: junit('dapr'),
};

export default config;
