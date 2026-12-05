import type { Config } from 'jest';
import { base, junit } from './jest-base';

/** API tests: a real Nest HTTP app per controller driven through Supertest; infrastructure providers are stubbed. */
const config: Config = {
  ...base,
  displayName: 'backend:api',
  testMatch: ['<rootDir>/test/api/**/*.api-spec.ts'],
  coverageDirectory: '<rootDir>/reports/coverage/api',
  reporters: junit('api'),
};

export default config;
