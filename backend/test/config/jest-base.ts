import type { Config } from 'jest';
import * as path from 'path';

/** Backend root (…/backend), independent of where Jest is launched from. */
export const ROOT = path.resolve(__dirname, '../..');

/**
 * Settings shared by the three backend suites. Each suite config adds its own `displayName`, `testMatch`,
 * setup and report names — so a suite can NEVER accidentally pick up another suite's files.
 *
 * ts-jest runs with `isolatedModules` (fast, no type-check): type errors are the job of `npm run typecheck`.
 */
export const base: Config = {
  rootDir: ROOT,
  moduleFileExtensions: ['js', 'json', 'ts'],
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': ['ts-jest', { isolatedModules: true, diagnostics: false }] },
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  setupFiles: ['<rootDir>/test/config/setup-env.ts'],
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/tracing.ts', '!src/**/*.module.ts', '!src/**/*.dto.ts'],
  coverageReporters: ['text-summary', 'lcov', 'cobertura'],
  // CI sets JEST_COVERAGE=true (docker-compose.test.yml passes it through) so lcov is produced for SonarQube. Off by default: no slowdown locally.
  collectCoverage: process.env.JEST_COVERAGE === 'true',
  // A suite that matches no test files must FAIL, never "pass" with nothing run.
  passWithNoTests: false,
};

/** Machine-readable JUnit report (reports/junit/<name>.xml) for the future CI "publish reports" stage. */
export const junit = (name: string): Config['reporters'] => ['default', ['jest-junit', { outputDirectory: '<rootDir>/reports/junit', outputName: `${name}.xml`, suiteName: `backend-${name}` }]];
