import type { Config } from 'jest';
import { base, junit } from './jest-base';

/** Unit tests: pure logic with every collaborator faked. No database, Redis, Kafka or network. */
const config: Config = {
  ...base,
  displayName: 'backend:unit',
  testMatch: ['<rootDir>/test/unit/**/*.spec.ts'],
  coverageDirectory: '<rootDir>/reports/coverage/unit',
  reporters: junit('unit'),
};

export default config;
