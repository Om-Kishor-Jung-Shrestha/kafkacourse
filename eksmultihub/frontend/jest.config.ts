import type { Config } from 'jest';
import nextJest from 'next/jest.js';

/**
 * Three Jest PROJECTS, selected with `--selectProjects` (see package.json scripts). Which project a test file belongs to is
 * decided by its NAME, so the three kinds can live side by side in a feature's `__tests__/` folder:
 *
 *   *.test.ts(x)               → unit        pure functions, hooks, single components (jsdom, no network)
 *   *.integration.test.ts(x)   → integration several modules together, HTTP served by MSW (jsdom + fetch)
 *   *-api.test.ts              → api         API request/response behaviour against MSW (node)
 *
 * Playwright E2E specs live in tests/e2e and are never picked up by Jest.
 */
const createJestConfig = nextJest({ dir: './' });

const INTEGRATION = '\\.integration\\.test\\.[tj]sx?$';
const API = '-api\\.test\\.[tj]sx?$';

const common: Config = {
  rootDir: '.',
  clearMocks: true,
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  setupFiles: ['<rootDir>/jest.env.ts'],
};
const ignore = ['/node_modules/', '/.next/', '<rootDir>/tests/e2e/'];

/**
 * msw 2 depends on ESM-only packages (rettime, until-async, @mswjs/*, @open-draft/*, …). Jest cannot `require()` them untransformed
 * ("SyntaxError: Cannot use import statement outside a module"), so they must go through the SWC transform like our own code.
 *
 * next/jest ALWAYS prepends '/node_modules/' to transformIgnorePatterns, which would swallow any pattern we pass in. So we let
 * next/jest build the config, then replace the ignore list on the RESOLVED config.
 */
const ESM_PACKAGES = ['msw', 'rettime', 'until-async', '@mswjs', '@bundled-es-modules', '@open-draft', 'strict-event-emitter', 'outvariant', 'headers-polyfill', 'is-node-process'];
const TRANSFORM_IGNORE = [`/node_modules/(?!(?:\\.pnpm/)?(?:${ESM_PACKAGES.join('|')})(?:/|@))`, '^.+\\.module\\.(css|sass|scss)$'];

const withEsmDeps =
  (resolve: () => Promise<Config>) =>
  async (): Promise<Config> => ({ ...(await resolve()), transformIgnorePatterns: TRANSFORM_IGNORE });

const suite = process.env.JEST_SUITE ?? 'all';

const config = async (): Promise<Config> => {
  const projects = await Promise.all([
    createJestConfig({
      ...common,
      displayName: 'unit',
      testEnvironment: 'jest-environment-jsdom',
      testMatch: ['<rootDir>/src/**/__tests__/**/*.test.{ts,tsx}'],
      testPathIgnorePatterns: [...ignore, INTEGRATION, API],
      setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
    }),
    createJestConfig({
      ...common,
      displayName: 'integration',
      testEnvironment: '<rootDir>/jest.environment.cjs', // jest-fixed-jsdom (jsdom + Node's fetch/Request/Response, as MSW 2 requires) + Node's AbortSignal, see the file
      testMatch: ['<rootDir>/src/**/__tests__/**/*.integration.test.{ts,tsx}'],
      testPathIgnorePatterns: ignore,
      setupFilesAfterEnv: ['<rootDir>/jest.setup.ts', '<rootDir>/jest.msw.setup.ts'],
    }),
    createJestConfig({
      ...common,
      displayName: 'api',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/src/**/__tests__/**/*-api.test.ts'],
      testPathIgnorePatterns: ignore,
      setupFilesAfterEnv: ['<rootDir>/jest.msw.setup.ts'],
    }),
  ].map((make) => withEsmDeps(make)()));

  return {
    projects,
    // A run that matches no tests must FAIL, never "pass" having executed nothing.
    passWithNoTests: false,
    collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts', '!src/**/__tests__/**', '!src/mocks/**', '!src/app/**/layout.tsx'],
    // CI (docker-compose.test.yml) sets JEST_COVERAGE=true and JEST_SUITE=<unit|integration|api> so every suite writes its OWN lcov + junit file
    // into reports/ (the only writable mount of the test container) instead of overwriting the previous suite's. Locally both are unset.
    collectCoverage: process.env.JEST_COVERAGE === 'true',
    coverageDirectory: `reports/coverage/${suite}`,
    coverageReporters: ['text-summary', 'lcov', 'cobertura'],
    reporters: ['default', ['jest-junit', { outputDirectory: 'reports/junit', outputName: `jest-${suite}.xml`, suiteName: `frontend-${suite}` }]],
  };
};

export default config;
