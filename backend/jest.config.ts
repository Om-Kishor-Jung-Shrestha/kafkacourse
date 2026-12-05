import type { Config } from 'jest';
import unit from './test/config/jest-unit.config';
import api from './test/config/jest-api.config';

/** Options that Jest only accepts at the top level, not inside a `projects` entry. */
const GLOBAL_ONLY = ['reporters', 'coverageDirectory', 'coverageReporters', 'maxWorkers', 'forceExit', 'globalSetup', 'passWithNoTests'] as const;
const asProject = (c: Config): Config => {
  const copy: Record<string, unknown> = { ...c };
  for (const k of GLOBAL_ONLY) delete copy[k];
  return copy as Config;
};

/**
 * Convenience config for `npm run test:watch` and `npm run test:cov`: the infrastructure-free suites (unit + API).
 * The integration suite needs Docker services, so it is only ever run explicitly via `npm run test:integration`.
 * Every individual category has its own config under test/config/ and its own npm script.
 */
const config: Config = {
  projects: [asProject(unit), asProject(api)],
  coverageDirectory: '<rootDir>/coverage/all',
  coverageReporters: ['text-summary', 'lcov', 'cobertura'],
  passWithNoTests: false,
};

export default config;
